package auth

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct {
	S          *Service
	TrustProxy bool // whether X-Forwarded-For names the caller
}

func (h Handler) origin(r *http.Request, device string) Origin {
	return Origin{Device: device, IP: middleware.ClientIP(r, h.TrustProxy)}
}

// PublicRoutes are mounted without authentication (and behind the IP rate limiter).
func (h Handler) PublicRoutes(r chi.Router) {
	r.Post("/auth/register", h.register)
	r.Post("/auth/login", h.login)
	r.Post("/auth/google", h.google)
	r.Post("/auth/forgot-password", h.forgot)
	r.Post("/auth/reset-password", h.reset)
	r.Post("/auth/first-password", h.firstPassword)
}

// RefreshRoutes are public but rate limited separately (refresh runs routinely in the background).
func (h Handler) RefreshRoutes(r chi.Router) {
	r.Post("/auth/refresh", h.refresh)
	r.Get("/auth/config", h.config)
}

// AuthedRoutes require a valid access token but not a verified email.
func (h Handler) AuthedRoutes(r chi.Router) {
	r.Get("/auth/me", h.me)
	r.Post("/auth/logout", h.logout)
	r.Post("/auth/logout-all", h.logoutAll)
	r.Post("/auth/change-password", h.changePassword)
	r.Post("/me/pause", h.pause)
	r.Post("/auth/verify-email", h.verify)
	r.Post("/auth/resend-verification", h.resend)
}

func (h Handler) config(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, h.S.PublicConfig())
}

func (h Handler) register(w http.ResponseWriter, r *http.Request) {
	var in RegisterInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.Register(r.Context(), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, res)
}

func (h Handler) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Device   string `json:"device"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.Login(r.Context(), in.Email, in.Password, h.origin(r, in.Device))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h Handler) google(w http.ResponseWriter, r *http.Request) {
	var in struct {
		IDToken     string `json:"id_token"`
		AcceptTerms bool   `json:"accept_terms"`
		Device      string `json:"device"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.Google(r.Context(), in.IDToken, in.AcceptTerms, h.origin(r, in.Device))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	status := http.StatusOK
	if res.NewUser {
		status = http.StatusCreated
	}
	httpx.JSON(w, status, res)
}

func (h Handler) me(w http.ResponseWriter, r *http.Request) {
	u, err := h.S.Me(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}

func (h Handler) logoutAll(w http.ResponseWriter, r *http.Request) {
	if err := h.S.LogoutAll(r.Context(), middleware.MustUserID(r.Context())); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) changePassword(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
		ConfirmPassword string `json:"confirm_password"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	t, err := h.S.ChangePassword(r.Context(), middleware.MustUserID(r.Context()), in.CurrentPassword, in.NewPassword, in.ConfirmPassword)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, t)
}

func (h Handler) pause(w http.ResponseWriter, r *http.Request) {
	if err := h.S.Pause(r.Context(), middleware.MustUserID(r.Context())); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) refresh(w http.ResponseWriter, r *http.Request) {
	var in struct {
		RefreshToken string `json:"refresh_token"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	t, err := h.S.Refresh(r.Context(), in.RefreshToken)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, t)
}

func (h Handler) logout(w http.ResponseWriter, r *http.Request) {
	var in struct {
		RefreshToken string `json:"refresh_token"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.S.Logout(r.Context(), middleware.MustUserID(r.Context()), in.RefreshToken); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) verify(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Code string `json:"code"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	u, err := h.S.VerifyEmail(r.Context(), middleware.MustUserID(r.Context()), in.Code)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}

func (h Handler) resend(w http.ResponseWriter, r *http.Request) {
	if err := h.S.ResendVerification(r.Context(), middleware.MustUserID(r.Context())); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) forgot(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email  string `json:"email"`
		Client string `json:"client"` // "admin" links to the dashboard; anything else to the app
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.S.ForgotPassword(r.Context(), in.Email, in.Client == "admin"); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func (h Handler) reset(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token           string `json:"token"`
		NewPassword     string `json:"new_password"`
		ConfirmPassword string `json:"confirm_password"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.S.ResetPassword(r.Context(), in.Token, in.NewPassword, in.ConfirmPassword); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) firstPassword(w http.ResponseWriter, r *http.Request) {
	var in FirstPasswordInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.FirstPassword(r.Context(), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}
