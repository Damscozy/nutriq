// Package app wires domain modules into the HTTP router. cmd/api and the integration tests both use it.
package app

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	apidocs "github.com/nutriq/backend/docs/api"
	"github.com/nutriq/backend/internal/adminpanel"
	"github.com/nutriq/backend/internal/assistant"
	"github.com/nutriq/backend/internal/auth"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/eligibility"
	"github.com/nutriq/backend/internal/experiments"
	"github.com/nutriq/backend/internal/feedback"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/health"
	"github.com/nutriq/backend/internal/households"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/integrations/delivery"
	"github.com/nutriq/backend/internal/integrations/google"
	"github.com/nutriq/backend/internal/integrations/openai"
	"github.com/nutriq/backend/internal/mealplans"
	"github.com/nutriq/backend/internal/messages"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/notifications/push"
	"github.com/nutriq/backend/internal/onboarding"
	"github.com/nutriq/backend/internal/platform/ratelimit"
	"github.com/nutriq/backend/internal/preferences"
	"github.com/nutriq/backend/internal/productanalytics"
	"github.com/nutriq/backend/internal/profiles"
	"github.com/nutriq/backend/internal/recommendations"
	"github.com/nutriq/backend/internal/regions"
	"github.com/nutriq/backend/internal/revenuecat"
	"github.com/nutriq/backend/internal/subscriptions"
	"github.com/nutriq/backend/internal/tracking"
	"github.com/nutriq/backend/internal/users"
)

type Deps struct {
	Config  config.Config
	Pool    *pgxpool.Pool
	Redis   *redis.Client // optional; readiness reports it when set
	Limiter ratelimit.Limiter
	Mailer  mailer.Mailer
	// LLM overrides the AI provider (tests use a scripted fake). When nil, a real OpenAI client is created only
	// if OPENAI_API_KEY is configured; otherwise AI endpoints return 503 AI_NOT_CONFIGURED.
	LLM openai.LLM
	// Google overrides the Google ID-token verifier (tests point it at a local key set).
	Google *google.Verifier
	// RevenueCat overrides the RevenueCat REST client (tests use a fake). When nil, a real client is created only
	// if REVENUECAT_SECRET_API_KEY is configured.
	RevenueCat subscriptions.CustomerInfoSource
	// Prices overrides the RevenueCat v2 client behind the admin dashboard's prices (tests use a fake). When nil, a real
	// client is created only if REVENUECAT_V2_API_KEY and REVENUECAT_PROJECT_ID are configured.
	Prices adminpanel.Pricer
	// Push overrides the push notification service (tests use a fake).
	Push push.Service
	// Health records what the endpoints and outside services do. When nil, one is created for this App.
	Health *health.Recorder
}

type App struct {
	Router http.Handler
	Auth   *auth.Service
}

func New(d Deps) *App {
	q := db.New(d.Pool)
	tx := database.PoolTx{Pool: d.Pool}
	cfg := d.Config
	rec := d.Health
	if rec == nil {
		rec = health.New()
	}
	issuer := auth.TokenIssuer{Secret: cfg.JWTSecret, TTL: cfg.AccessTokenTTL}
	gv := d.Google
	if gv == nil {
		gv = google.NewVerifier(cfg.GoogleClientIDs)
		rec.Client(health.Google, gv.HTTP)
	}
	authSvc := auth.NewService(q, tx, issuer, d.Mailer, auth.Options{
		RefreshTTL: cfg.RefreshTokenTTL, ReuseGrace: cfg.RefreshReuseGrace, BcryptCost: cfg.BcryptCost, Password: cfg.Password, ResetTTL: cfg.PasswordResetTTL,
		ResetURL: cfg.PasswordResetURL, AdminURL: cfg.AdminURL, TermsVersion: cfg.TermsVersion, PrivacyVersion: cfg.PrivacyVersion, GoogleVerifier: gv,
	})
	regionSvc := regions.Service{Q: q, Tx: tx}
	profileSvc := profiles.Service{Q: q, Tx: tx, Regions: regionSvc}
	prefSvc := preferences.Service{Q: q, Tx: tx}
	foodSvc := foods.Service{Q: q, Tx: tx, Eligibility: eligibility.Checker{Q: q}}

	llm := d.LLM
	if llm == nil && cfg.AIConfigured() {
		ai := openai.New(cfg.OpenAIAPIKey, cfg.OpenAIModel, cfg.OpenAIBaseURL)
		rec.Client(health.OpenAI, ai.HTTP)
		llm = ai
	}
	subSvc := &subscriptions.Service{Q: q, Tx: tx, WebhookConfigured: cfg.RevenueCat.WebhookConfigured(),
		AcceptSandbox: cfg.RevenueCat.AcceptSandbox, Customers: d.RevenueCat, AIEnabled: llm != nil, Mailer: d.Mailer}
	if subSvc.Customers == nil && cfg.RevenueCat.APIConfigured() {
		subSvc.Customers = purchases(cfg, rec)
	}
	gate := subscriptions.Gate{Q: q, AIEnabled: llm != nil}
	expSvc := experiments.Service{Q: q, Tx: tx, Tiers: gate, Env: cfg.Env}
	analyticsSvc := productanalytics.Service{Q: q, Tx: tx, Tiers: gate, Reports: productanalytics.NewReports()}
	feedbackSvc := feedback.Service{Q: q, Tx: tx, Mailer: d.Mailer}
	householdH := households.Handler{S: households.Service{Q: q, Tx: tx, Eligibility: eligibility.Checker{Q: q}}}
	planSvc := mealplans.Service{Q: q, Tx: tx}
	chat := assistant.Chat{Q: q}
	if llm != nil {
		deliv := delivery.New(delivery.Config{
			ChowdeckBaseURL:      cfg.Delivery.ChowdeckBaseURL,
			ChowdeckAPIKey:       cfg.Delivery.ChowdeckAPIKey,
			ChowdeckMerchantRefs: cfg.Delivery.ChowdeckMerchantRefs,
			GlovoBaseURL:         cfg.Delivery.GlovoBaseURL,
			GlovoAPIToken:        cfg.Delivery.GlovoAPIToken,
			GlovoChainID:         cfg.Delivery.GlovoChainID,
			GlovoVendorIDs:       cfg.Delivery.GlovoVendorIDs,
			HeyfoodBaseURL:       cfg.Delivery.HeyfoodBaseURL,
			HeyfoodAPIToken:      cfg.Delivery.HeyfoodAPIToken,
		})
		aiDeps := assistant.Deps{Q: q, Profiles: profileSvc, Prefs: prefSvc, Plans: planSvc, Delivery: deliv, Gate: gate}
		planSvc.AI = &assistant.Planner{LLM: llm, Plans: planSvc, Deps: aiDeps}
		aiDeps.Plans = planSvc
		chat.Orchestrator = assistant.NewOrchestrator(llm, aiDeps)
	}

	prices := d.Prices
	if prices == nil && cfg.RevenueCat.PricingConfigured() {
		rc := revenuecat.New(cfg.RevenueCat.V2APIURL, cfg.RevenueCat.V2APIKey, cfg.RevenueCat.ProjectID)
		rec.Client(health.Prices, rc.HTTP)
		prices = rc
	}
	adminH := adminpanel.Handler{S: &adminpanel.Service{Q: q, Tx: tx, Subs: subSvc, Auth: authSvc, AdminURL: cfg.AdminURL, Store: prices, Setup: adminpanel.Setup{
		Environment: cfg.Env, AI: llm != nil, PurchaseSync: subSvc.Customers != nil, PurchaseWebhook: subSvc.WebhookConfigured,
		Pricing: prices != nil, AcceptsSandbox: cfg.RevenueCat.AcceptSandbox, RevenueCatProject: cfg.RevenueCat.ProjectID}}}

	pusher := d.Push
	if pusher == nil {
		pusher = Push(cfg, rec)
	}
	messagesH := messages.Handler{S: messages.Service{Q: q, Tx: tx, Push: pusher, Mailer: mailer.Direct(d.Mailer)}}

	healthSvc := health.Service{Q: q, Tx: tx, Rec: rec, Redis: d.Redis, Ping: d.Pool.Ping, Providers: map[string]bool{
		health.Email: cfg.MailDriver != "log", health.Push: true, health.Purchases: subSvc.Customers != nil, health.Prices: prices != nil,
		health.Google: len(cfg.GoogleClientIDs) > 0, health.OpenAI: llm != nil}}

	r := chi.NewRouter()
	// Recoverer comes last, so that a crash is logged and counted as the 500 it becomes.
	r.Use(middleware.RequestID, middleware.SecurityHeaders, middleware.CORS(cfg.CORSAllowedOrigins), middleware.AccessLog(rec.Observe), middleware.Recoverer)
	r.NotFound(func(w http.ResponseWriter, r *http.Request) { httpx.Fail(w, r, httpx.ErrNotFound) })
	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		httpx.Fail(w, r, httpx.NewError(http.StatusMethodNotAllowed, httpx.CodeValidation, "Method not allowed."))
	})

	// Liveness never touches dependencies; readiness checks Postgres and Redis. /healthz and /readyz are aliases.
	for _, p := range []string{"/health", "/healthz"} {
		r.Get(p, func(w http.ResponseWriter, _ *http.Request) {
			httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
		})
	}
	r.Get("/ready", readiness(d))
	r.Get("/readyz", readiness(d))
	index := map[string]string{"name": "NutriQ API", "version": "v1"}
	if !cfg.IsProduction() {
		// The page loads a script from another site, and in production it would share its origin with the dashboard.
		apidocs.Mount(r)
		index["docs"] = "/api/docs"
	}

	r.Route("/api/v1", func(r chi.Router) {
		r.Get("/", func(w http.ResponseWriter, _ *http.Request) {
			httpx.JSON(w, http.StatusOK, index)
		})
		r.Group(func(r chi.Router) {
			// Server-to-server: authenticated by the shared Authorization value and/or HMAC signature, not a user token.
			r.Use(middleware.RateLimitByIP(d.Limiter, "webhooks", 300, time.Minute, cfg.TrustProxyHeaders))
			subscriptions.WebhookHandler{S: subSvc, Auth: cfg.RevenueCat.WebhookAuth, SigningSecret: cfg.RevenueCat.WebhookSigningSecret,
				MaxSkew: cfg.RevenueCat.WebhookMaxSkew}.Routes(r)
		})
		authH := auth.Handler{S: authSvc, Limiter: d.Limiter, TrustProxy: cfg.TrustProxyHeaders}
		r.Group(func(r chi.Router) {
			r.Use(middleware.RateLimitByIP(d.Limiter, "auth", 10, time.Minute, cfg.TrustProxyHeaders))
			authH.PublicRoutes(r)
		})
		r.Group(func(r chi.Router) {
			// Token refresh runs routinely in the background, so it gets its own, larger bucket.
			r.Use(middleware.RateLimitByIP(d.Limiter, "refresh", 30, time.Minute, cfg.TrustProxyHeaders))
			authH.RefreshRoutes(r)
		})
		r.Group(func(r chi.Router) {
			r.Use(middleware.RateLimitByIP(d.Limiter, "unsubscribe", 30, time.Minute, cfg.TrustProxyHeaders))
			messagesH.PublicRoutes(r)
		})
		r.Group(func(r chi.Router) {
			r.Use(middleware.Authenticate(issuer))
			r.Use(middleware.RateLimitByUser(d.Limiter, "default", 120, time.Minute))
			r.Use(middleware.RequireSession(authSvc))

			// Allowed before email verification (contract: /me, /auth/*, /onboarding*, /profile, /preferences, /foods*).
			authH.AuthedRoutes(r)
			users.Handler{S: users.Service{Q: q, Auth: authSvc, Profiles: profileSvc, Preferences: prefSvc}, Limiter: d.Limiter}.Routes(r)
			onboarding.Handler{S: onboarding.Service{Q: q, Tx: tx, Profiles: profileSvc}}.Routes(r)
			profiles.Handler{S: profileSvc}.Routes(r)
			regions.Handler{S: regionSvc}.Routes(r)
			r.Group(func(r chi.Router) {
				r.Use(middleware.RateLimitByUser(d.Limiter, "analytics", 60, time.Minute))
				productanalytics.Handler{S: analyticsSvc}.Routes(r)
			})
			preferences.Handler{S: prefSvc}.Routes(r)
			foods.Handler{S: foodSvc}.Routes(r)
			foods.Handler{S: foodSvc}.FavouriteRoutes(r)

			// Everything else requires a verified email.
			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireVerified)
				r.Group(func(r chi.Router) {
					// Sync and restore call RevenueCat: a tighter per-user budget.
					r.Use(middleware.RateLimitByUser(d.Limiter, "subscriptions", 30, time.Minute))
					subscriptions.Handler{S: subSvc}.Routes(r)
				})
				assistant.StatusHandler{Configured: llm != nil, Model: cfg.OpenAIModel}.Routes(r)
				foodH := foods.Handler{S: foodSvc}
				foodH.CalculationRoutes(r)
				r.Group(func(r chi.Router) {
					// Catalogue management: role checked against the database on every request.
					r.Use(foods.RequireRole(q, foods.CatalogueRoles...))
					foods.AdminHandler{S: foodSvc}.Routes(r)
				})
				r.Group(func(r chi.Router) {
					// Regional configuration changes what every user can select: admin only.
					r.Use(foods.RequireRole(q, "admin"))
					regions.Handler{S: regionSvc}.AdminRoutes(r)
					experiments.Handler{S: expSvc}.AdminRoutes(r)
					adminH.AdminRoutes(r)
					healthSvc.AdminRoutes(r)
					messagesH.AdminRoutes(r)
					r.Group(func(r chi.Router) {
						// Each call sends an email.
						r.Use(middleware.RateLimitByUser(d.Limiter, "admin_invites", 30, time.Hour))
						adminH.InviteRoutes(r)
					})
				})
				r.Group(func(r chi.Router) {
					r.Use(foods.RequireRole(q, adminpanel.StaffRoles...))
					adminH.StaffRoutes(r)
				})
				messagesH.Routes(r)
				experiments.Handler{S: expSvc}.Routes(r)
				r.Group(func(r chi.Router) {
					r.Use(expSvc.RequireFeature("feature.recommendations"))
					recommendations.Handler{S: recommendations.Service{Q: q, Tx: tx}}.Routes(r)
				})
				r.Group(func(r chi.Router) {
					r.Use(expSvc.RequireFeature("feature.households"))
					householdH.Routes(r)
				})
				r.Group(func(r chi.Router) {
					r.Use(expSvc.RequireFeature("feature.households"))
					// Invite codes must not be guessable by brute force.
					r.Use(middleware.RateLimitByUser(d.Limiter, "household_join", 10, time.Hour))
					householdH.JoinRoutes(r)
				})
				r.Group(func(r chi.Router) {
					r.Use(middleware.RateLimitByUser(d.Limiter, "feedback", 30, time.Hour))
					feedback.Handler{S: feedbackSvc}.Routes(r)
				})
				r.Group(func(r chi.Router) {
					// The catalogue team handles food corrections through the same inbox.
					r.Use(foods.RequireRole(q, foods.CatalogueRoles...))
					feedback.Handler{S: feedbackSvc}.AdminRoutes(r)
				})
				r.Group(func(r chi.Router) {
					// Aggregates only; analysts can read them without catalogue or config rights.
					r.Use(foods.RequireRole(q, "admin", "analyst"))
					productanalytics.Handler{S: analyticsSvc}.AdminRoutes(r)
				})
				mealplans.Handler{S: planSvc, Profiles: profileSvc, Gate: gate}.Routes(r)
				trackingH := tracking.Handler{S: tracking.Service{Q: q, Profiles: profileSvc, Plans: planSvc}, Gate: gate}
				if llm != nil {
					trackingH.Insights = assistant.InsightWriter{LLM: llm}
				}
				trackingH.Routes(r)
				r.Group(func(r chi.Router) {
					// AI calls are costly: a tighter per-user budget on top of the default limit.
					r.Use(middleware.RateLimitByUser(d.Limiter, "assistant", 20, time.Minute))
					r.Use(expSvc.RequireFeature("feature.assistant"))
					assistant.Handler{Chat: chat, Q: q, Quota: gate}.Routes(r)
				})
			})
		})
	})
	return &App{Router: r, Auth: authSvc}
}

func readiness(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		status := map[string]string{"postgres": "ok", "redis": "ok"}
		ok := true
		if err := d.Pool.Ping(ctx); err != nil {
			status["postgres"], ok = "unavailable", false
		}
		if d.Redis == nil {
			status["redis"] = "not_configured"
		} else if err := d.Redis.Ping(ctx).Err(); err != nil {
			status["redis"], ok = "unavailable", false
		}
		code := http.StatusOK
		if !ok {
			code = http.StatusServiceUnavailable
		}
		httpx.JSON(w, code, status)
	}
}
