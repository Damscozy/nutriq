package app_test

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

func pngBase64(t *testing.T) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 4, 3))
	img.Set(1, 1, color.RGBA{R: 200, A: 255})
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(b.Bytes())
}

func TestFeedbackAndFoodCorrections(t *testing.T) {
	h := newHarness(t)
	u := h.verifiedUser("feedback@example.com")
	other := h.verifiedUser("feedback-other@example.com")

	if r := h.do("POST", "/api/v1/feedback", u.access, map[string]any{"kind": "rating", "rating": 5, "platform": "ios", "app_version": "1.0.0"}); r.Status != 201 {
		t.Fatalf("rating: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/feedback", u.access, map[string]any{"kind": "rating", "rating": 9}); r.Status != 422 {
		t.Fatalf("bad rating: %d", r.Status)
	}
	issue := h.do("POST", "/api/v1/feedback", u.access, map[string]any{"kind": "issue", "area": "tracking", "message": "Water log did not save offline", "screen": "hydration"})
	if issue.Status != 201 {
		t.Fatalf("issue: %d %v", issue.Status, issue.Body)
	}
	issueID := issue.data()["id"].(string)

	// Screenshot: re-encoded, owner only, max 3.
	att := h.do("POST", "/api/v1/feedback/"+issueID+"/attachments", u.access, map[string]any{"content_type": "image/png", "data_base64": pngBase64(t)})
	if att.Status != 201 || att.data()["width"] != 4.0 {
		t.Fatalf("attach: %d %v", att.Status, att.Body)
	}
	if r := h.do("POST", "/api/v1/feedback/"+issueID+"/attachments", other.access, map[string]any{"content_type": "image/png", "data_base64": pngBase64(t)}); r.Status != 404 {
		t.Fatalf("someone else's feedback: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/feedback/"+issueID+"/attachments", u.access, map[string]any{"content_type": "image/png",
		"data_base64": base64.StdEncoding.EncodeToString([]byte("<svg>not an image</svg>"))}); r.Status != 422 {
		t.Fatalf("not an image: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/feedback/"+issueID, other.access, nil); r.Status != 404 {
		t.Fatalf("read other's feedback: %d", r.Status)
	}

	// Food correction: stored as a report; the food is unchanged.
	jollof := obj(list(h.do("GET", "/api/v1/foods?q=jollof", u.access, nil).data()["items"])[0])
	foodID := jollof["id"].(string)
	before := h.countRows(`SELECT count(*) FROM food_audit_log WHERE food_id = $1`, foodID)
	corr := h.do("POST", "/api/v1/feedback", u.access, map[string]any{"kind": "food_correction", "food_id": foodID, "message": "Calories look too low",
		"correction": map[string]any{"field": "nutrition", "suggested_value": "about 180 kcal per 100 g", "source": "home recipe"}})
	if corr.Status != 201 || corr.data()["area"] != "foods" || corr.data()["status"] != "new" {
		t.Fatalf("correction: %d %v", corr.Status, corr.Body)
	}
	if r := h.do("POST", "/api/v1/feedback", u.access, map[string]any{"kind": "food_correction", "food_id": foodID,
		"correction": map[string]any{"field": "colour", "suggested_value": "x"}}); r.Status != 422 {
		t.Fatalf("bad field: %d", r.Status)
	}
	if after := h.countRows(`SELECT count(*) FROM food_audit_log WHERE food_id = $1`, foodID); after != before {
		t.Fatal("a correction must not change the catalogue")
	}
	if n := len(list(h.do("GET", "/api/v1/feedback", u.access, nil).data()["items"])); n != 3 {
		t.Fatalf("own list: %d", n)
	}

	// Inbox: catalogue roles only.
	if r := h.do("GET", "/api/v1/admin/feedback", u.access, nil); r.Status != 403 {
		t.Fatalf("user inbox: %d", r.Status)
	}
	m := h.admin("catalogue@example.com") // nutrition_data_manager
	inbox := list(h.do("GET", "/api/v1/admin/feedback?kind=food_correction&food_id="+foodID, m.access, nil).data()["items"])
	if len(inbox) != 1 || obj(inbox[0])["food_name"] == nil || obj(inbox[0])["user_id"] == nil {
		t.Fatalf("inbox: %v", inbox)
	}
	corrID := corr.data()["id"].(string)
	tr := h.do("PATCH", "/api/v1/admin/feedback/"+corrID, m.access, map[string]any{"status": "resolved", "priority": "high",
		"resolution_note": "Checked against a reviewed recipe; values updated in the catalogue."})
	if tr.Status != 200 || tr.data()["status"] != "resolved" || len(list(tr.data()["events"])) != 1 || tr.data()["resolved_at"] == nil {
		t.Fatalf("triage: %d %v", tr.Status, tr.Body)
	}
	if r := h.do("PATCH", "/api/v1/admin/feedback/"+corrID, m.access, map[string]any{"status": "done"}); r.Status != 422 {
		t.Fatalf("bad status: %d", r.Status)
	}
	// The submitter sees the outcome.
	if own := h.do("GET", "/api/v1/feedback/"+corrID, u.access, nil).data(); own["status"] != "resolved" || own["resolution_note"] == nil {
		t.Fatalf("own view: %v", own)
	}
	// Emails: one for the problem report and one for the reply; none for the rating.
	if got := h.sent("feedback@example.com"); !strings.HasSuffix(got, "We got your message\nA reply from NutriQ support") {
		t.Fatalf("emails:\n%s", got)
	}
	// Attachments are served to staff only, as images.
	attID := att.data()["id"].(string)
	if raw := h.raw("GET", "/api/v1/admin/feedback/"+issueID+"/attachments/"+attID, m.access); len(raw) < 8 || raw[1:4] != "PNG" {
		t.Fatalf("attachment bytes: %q", raw[:8])
	}
	sum := h.do("GET", "/api/v1/admin/feedback/summary", m.access, nil).data()
	if sum["average_rating_90d"] != 5.0 || obj(obj(sum["counts"])["food_correction"])["resolved"] != 1.0 {
		t.Fatalf("summary: %v", sum)
	}
}
