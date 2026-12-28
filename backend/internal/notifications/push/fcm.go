package push

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	defaultTokenURI   = "https://oauth2.googleapis.com/token"
	fcmMessagingScope = "https://www.googleapis.com/auth/firebase.messaging"
	fcmEndpointBase   = "https://fcm.googleapis.com/v1/projects"
)

// FCMConfig configures Firebase Cloud Messaging HTTP v1 delivery using a Google service account JSON key.
type FCMConfig struct {
	ProjectID          string
	ServiceAccountJSON string
	EndpointBase       string // tests only
	TokenURI           string // tests only
	HTTP               *http.Client
}

type serviceAccountKey struct {
	ProjectID   string `json:"project_id"`
	PrivateKey  string `json:"private_key"`
	ClientEmail string `json:"client_email"`
	TokenURI    string `json:"token_uri"`
}

// FCM delivers push notifications directly via Firebase Cloud Messaging HTTP v1.
type FCM struct {
	projectID   string
	clientEmail string
	privateKey  *rsa.PrivateKey
	tokenURI    string
	endpoint    string
	httpClient  *http.Client

	mu          sync.Mutex
	accessToken string
	expiresAt   time.Time
}

// NewFCM parses the service account JSON (raw or base64-encoded) and returns an FCM sender.
func NewFCM(cfg FCMConfig) (*FCM, error) {
	raw := strings.TrimSpace(cfg.ServiceAccountJSON)
	if raw == "" {
		return nil, errors.New("fcm: service account JSON is empty")
	}
	if !strings.HasPrefix(raw, "{") {
		decoded, err := base64.StdEncoding.DecodeString(raw)
		if err != nil {
			return nil, fmt.Errorf("fcm: decode service account JSON: %w", err)
		}
		raw = string(decoded)
	}

	var sa serviceAccountKey
	if err := json.Unmarshal([]byte(raw), &sa); err != nil {
		return nil, fmt.Errorf("fcm: parse service account JSON: %w", err)
	}
	projectID := strings.TrimSpace(cfg.ProjectID)
	if projectID == "" {
		projectID = strings.TrimSpace(sa.ProjectID)
	}
	if projectID == "" {
		return nil, errors.New("fcm: project_id is required")
	}
	if strings.TrimSpace(sa.ClientEmail) == "" {
		return nil, errors.New("fcm: client_email is required in service account JSON")
	}
	privKey, err := parseRSAPrivateKey(sa.PrivateKey)
	if err != nil {
		return nil, fmt.Errorf("fcm: parse private_key: %w", err)
	}

	tokenURI := strings.TrimSpace(cfg.TokenURI)
	if tokenURI == "" {
		tokenURI = strings.TrimSpace(sa.TokenURI)
	}
	if tokenURI == "" {
		tokenURI = defaultTokenURI
	}

	base := strings.TrimRight(strings.TrimSpace(cfg.EndpointBase), "/")
	if base == "" {
		base = fcmEndpointBase
	}

	client := cfg.HTTP
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}

	return &FCM{
		projectID:   projectID,
		clientEmail: sa.ClientEmail,
		privateKey:  privKey,
		tokenURI:    tokenURI,
		endpoint:    fmt.Sprintf("%s/%s/messages:send", base, url.PathEscape(projectID)),
		httpClient:  client,
	}, nil
}

func (f *FCM) Send(ctx context.Context, msgs []Message) ([]Ticket, error) {
	if len(msgs) == 0 {
		return nil, nil
	}
	accessToken, err := f.getAccessToken(ctx)
	if err != nil {
		return nil, err
	}
	tickets := make([]Ticket, len(msgs))
	for i, m := range msgs {
		t, err := f.sendOne(ctx, accessToken, m)
		if err != nil {
			return nil, err
		}
		tickets[i] = t
	}
	return tickets, nil
}

func (f *FCM) Receipts(_ context.Context, _ []string) (map[string]string, error) {
	return nil, nil
}

func (f *FCM) sendOne(ctx context.Context, accessToken string, m Message) (Ticket, error) {
	androidNote := map[string]string{"channel_id": channel, "sound": "default"}
	if m.Key != "" {
		androidNote["tag"] = m.Key
	}
	apns := map[string]any{"payload": map[string]any{"aps": map[string]any{"sound": "default"}}}
	if m.Key != "" {
		apns["headers"] = map[string]string{"apns-collapse-id": m.Key}
	}
	msg := map[string]any{
		"token":        m.To,
		"notification": map[string]string{"title": m.Title, "body": m.Body},
		"android":      map[string]any{"priority": "HIGH", "notification": androidNote},
		"apns":         apns,
	}
	if len(m.Data) > 0 {
		msg["data"] = m.Data
	}
	body, err := json.Marshal(map[string]any{"message": msg})
	if err != nil {
		return Ticket{}, fmt.Errorf("fcm: marshal payload: %w", err)
	}

	reqCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, f.endpoint, bytes.NewReader(body))
	if err != nil {
		return Ticket{}, fmt.Errorf("fcm: build request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	res, err := f.httpClient.Do(req)
	if err != nil {
		return Ticket{}, fmt.Errorf("fcm: send request: %w", err)
	}
	defer res.Body.Close()

	if res.StatusCode >= 200 && res.StatusCode < 300 {
		return Ticket{}, nil
	}
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
	detail := string(raw)
	switch {
	case res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500:
		return Ticket{}, fmt.Errorf("fcm: status %d: %s", res.StatusCode, strings.TrimSpace(detail))
	case strings.Contains(detail, `"UNREGISTERED"`) || res.StatusCode == http.StatusNotFound:
		return Ticket{Error: NotRegistered}, nil
	case strings.Contains(detail, `"SENDER_ID_MISMATCH"`):
		return Ticket{Error: "MismatchSenderId"}, nil
	case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
		return Ticket{Error: "InvalidCredentials"}, nil
	default:
		return Ticket{Error: "InvalidMessage"}, nil
	}
}

func (f *FCM) getAccessToken(ctx context.Context) (string, error) {
	f.mu.Lock()
	if f.accessToken != "" && time.Now().Add(60*time.Second).Before(f.expiresAt) {
		tok := f.accessToken
		f.mu.Unlock()
		return tok, nil
	}
	f.mu.Unlock()

	now := time.Now()
	assertion, err := f.signJWT(now)
	if err != nil {
		return "", err
	}

	form := url.Values{}
	form.Set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer")
	form.Set("assertion", assertion)

	reqCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, f.tokenURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("fcm: build token request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	res, err := f.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("fcm: token request: %w", err)
	}
	defer res.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(res.Body, 4096))
	if err != nil {
		return "", fmt.Errorf("fcm: read token response: %w", err)
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return "", fmt.Errorf("fcm: token status %d: %s", res.StatusCode, strings.TrimSpace(string(raw)))
	}

	var parsed struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", fmt.Errorf("fcm: decode token response: %w", err)
	}
	if parsed.AccessToken == "" {
		return "", errors.New("fcm: empty access_token in response")
	}
	ttl := time.Duration(parsed.ExpiresIn) * time.Second
	if ttl <= 0 {
		ttl = 50 * time.Minute
	}

	f.mu.Lock()
	f.accessToken = parsed.AccessToken
	f.expiresAt = now.Add(ttl)
	f.mu.Unlock()
	return parsed.AccessToken, nil
}

func (f *FCM) signJWT(now time.Time) (string, error) {
	header, err := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT"})
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(map[string]any{
		"iss":   f.clientEmail,
		"scope": fcmMessagingScope,
		"aud":   f.tokenURI,
		"iat":   now.Unix(),
		"exp":   now.Add(time.Hour).Unix(),
	})
	if err != nil {
		return "", err
	}
	unsigned := base64.RawURLEncoding.EncodeToString(header) + "." + base64.RawURLEncoding.EncodeToString(claims)
	h := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, f.privateKey, crypto.SHA256, h[:])
	if err != nil {
		return "", fmt.Errorf("fcm: sign jwt: %w", err)
	}
	return unsigned + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

func parseRSAPrivateKey(pemStr string) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode([]byte(strings.ReplaceAll(pemStr, `\n`, "\n")))
	if block == nil {
		return nil, errors.New("invalid PEM block")
	}
	if key, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		if rsaKey, ok := key.(*rsa.PrivateKey); ok {
			return rsaKey, nil
		}
		return nil, errors.New("key is not RSA")
	}
	return x509.ParsePKCS1PrivateKey(block.Bytes)
}

// Router sends native FCM tokens directly through Firebase and ExponentPushToken[...] tokens through Expo.
type Router struct {
	FCM  Service
	Expo Service
}

func isExpoToken(token string) bool {
	return strings.HasPrefix(token, "ExponentPushToken[") || strings.HasPrefix(token, "ExpoPushToken[")
}

func (r Router) Send(ctx context.Context, msgs []Message) ([]Ticket, error) {
	var expoIdx, fcmIdx []int
	var expoMsgs, fcmMsgs []Message
	for i, m := range msgs {
		if isExpoToken(m.To) {
			expoIdx = append(expoIdx, i)
			expoMsgs = append(expoMsgs, m)
		} else {
			fcmIdx = append(fcmIdx, i)
			fcmMsgs = append(fcmMsgs, m)
		}
	}

	tickets := make([]Ticket, len(msgs))
	if len(fcmMsgs) > 0 {
		if r.FCM == nil {
			for _, idx := range fcmIdx {
				tickets[idx] = Ticket{Error: "InvalidCredentials"}
			}
		} else {
			got, err := r.FCM.Send(ctx, fcmMsgs)
			if err != nil {
				return nil, err
			}
			for j, idx := range fcmIdx {
				tickets[idx] = got[j]
			}
		}
	}
	if len(expoMsgs) > 0 {
		if r.Expo == nil {
			for _, idx := range expoIdx {
				tickets[idx] = Ticket{Error: "InvalidCredentials"}
			}
		} else {
			got, err := r.Expo.Send(ctx, expoMsgs)
			if err != nil {
				return nil, err
			}
			for j, idx := range expoIdx {
				tickets[idx] = got[j]
			}
		}
	}
	return tickets, nil
}

func (r Router) Receipts(ctx context.Context, tickets []string) (map[string]string, error) {
	if r.Expo == nil || len(tickets) == 0 {
		return nil, nil
	}
	return r.Expo.Receipts(ctx, tickets)
}
