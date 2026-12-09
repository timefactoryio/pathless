package pathless

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/timefactoryio/pathless/zero"
)

func TestCircuitURL(t *testing.T) {
	const fallback = "`${location.protocol}//${location.hostname}:1001`"
	for _, tt := range []struct {
		name string
		args []string
		url  string
	}{
		{name: "local"},
		{name: "production", args: []string{"timefactory.io", "api.timefactory.io"}, url: "https://api.timefactory.io"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			shell := string(NewPathless(tt.args...).Origin())
			want := `const circuit = "` + tt.url + `" || ` + fallback + ";"
			if !strings.Contains(shell, want) {
				t.Errorf("shell does not contain %q", want)
			}
		})
	}
}

func TestProductionCORSDoesNotAllowLocalOrigins(t *testing.T) {
	p := NewPathless("timefactory.io", "api.timefactory.io")
	handler := p.Path(p.origins...).Handler
	for _, tt := range []struct {
		origin string
		want   string
	}{
		{"https://timefactory.io", "https://timefactory.io"},
		{"http://localhost:1000", ""},
		{"http://127.0.0.1:1000", ""},
	} {
		req := httptest.NewRequest(http.MethodOptions, "/rebuild", nil)
		req.Header.Set("Origin", tt.origin)
		req.Header.Set("Access-Control-Request-Method", http.MethodPost)
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if got := res.Header().Get("Access-Control-Allow-Origin"); got != tt.want {
			t.Errorf("origin %q: Access-Control-Allow-Origin = %q, want %q", tt.origin, got, tt.want)
		}
	}
}

func TestPathServesResourcesAndActions(t *testing.T) {
	p := NewPathless()
	const route = "/rebuild"
	const origin = "http://localhost:1000"
	const loopback = "http://127.0.0.1:1000"
	p.Output(zero.N{{Meta: map[string]string{"name": "rebuild"}}})
	calls := 0
	if err := p.Post(route, func() { calls++ }); err != nil {
		t.Fatal(err)
	}

	handler := p.Path(p.origins...).Handler
	for _, tt := range []struct {
		name, method, origin, body string
		status                     int
		contentType                string
		invokes                    bool
	}{
		{"resource", "GET", origin, "", 200, "application/octet-stream", false},
		{"preflight", "OPTIONS", loopback, "", 204, "", false},
		{"foreign origin", "POST", "https://other.example", "", 403, "", false},
		{"nonempty body", "POST", origin, "{}", 400, "", false},
		{"action", "POST", origin, "", 200, "", true},
		{"loopback action", "POST", loopback, "", 200, "", true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			before := calls
			req := httptest.NewRequest(tt.method, route, strings.NewReader(tt.body))
			req.Header.Set("Origin", tt.origin)
			if tt.method == http.MethodOptions {
				req.Header.Set("Access-Control-Request-Method", http.MethodPost)
			}
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != tt.status || (calls > before) != tt.invokes {
				t.Fatalf("status = %d, callback calls = %d", res.Code, calls-before)
			}
			wantOrigin := tt.origin
			if tt.status == http.StatusForbidden {
				wantOrigin = ""
			}
			if got := res.Header().Get("Access-Control-Allow-Origin"); got != wantOrigin {
				t.Errorf("Access-Control-Allow-Origin = %q, want %q", got, wantOrigin)
			}
			if got := res.Header().Get("Vary"); got != "Origin" {
				t.Errorf("Vary = %q, want Origin", got)
			}
			if tt.contentType != "" && res.Header().Get("Content-Type") != tt.contentType {
				t.Errorf("Content-Type = %q, want %q", res.Header().Get("Content-Type"), tt.contentType)
			}
			if tt.method == http.MethodOptions && res.Header().Get("Access-Control-Allow-Methods") != "GET, HEAD, POST" {
				t.Errorf("preflight did not advertise GET, HEAD, and POST: %v", res.Header())
			}
			if tt.invokes && res.Body.Len() != 0 {
				t.Errorf("expected an empty action response, got %q", res.Body.Bytes())
			}
		})
	}
	t.Run("unregistered paths", func(t *testing.T) {
		before := calls
		for _, path := range []string{"/", route + "/extra"} {
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, httptest.NewRequest(http.MethodPost, path, nil))
			if res.Code != http.StatusNotFound || calls != before {
				t.Errorf("POST %s: status = %d, callback calls = %d", path, res.Code, calls-before)
			}
		}
	})
}

func TestPostEntryRegistration(t *testing.T) {
	p := NewPathless()
	const route = "/rebuild"
	callback := func() { t.Fatal("registration or encoding invoked the callback") }
	if err := p.Post(route, callback); err != nil {
		t.Fatal(err)
	}
	if err := p.Post(route, callback); err == nil {
		t.Fatal("Post accepted a duplicate route")
	}
	posts := p.Posts()
	if len(posts) != 1 || len(posts[0]) != 1 || posts[0][0].Callback == nil {
		t.Fatal("expected one registered action with its callback")
	}
	posts[0][0].Meta["name"] = "/changed"
	entries, err := zero.Decode(p.Posts()[0].Encode())
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Callback != nil ||
		entries[0].Meta["name"] != route || len(entries[0].Data) != 0 {
		t.Fatal("expected encoding to preserve the registered name but omit the callback")
	}
}
