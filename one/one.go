package one

import (
	"net/http"

	"github.com/timefactoryio/pathless/zero"
)

type One interface{}

type one struct {
	*Http
	zero   zero.Zero
	domain string
}

func NewOne(pathless string) One {
	shell := source.Pathless()
	return &one{
		Http:   NewHttp(pathless, shell.Meta["type"], shell.Data, source.Frames().Encode(true)),
		zero:   source,
		domain: pathless,
	}
}

type Http struct {
	Pathless *http.Server
	Path     *http.Server
}

func NewHttp(domain, contentType string, shell, frames []byte) *Http {
	h := &Http{}
	pathless := http.NewServeMux()
	path := http.NewServeMux()
	pathless.HandleFunc("/", h.pathless(contentType, shell))
	path.HandleFunc("/", h.path(frames))
	h.Pathless = &http.Server{Addr: ":1000", Handler: pathless}
	h.Path = &http.Server{Addr: ":1001", Handler: h.cors(domain, path)}
	return h
}

func (h *Http) pathless(contentType string, data []byte) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" || r.URL.RawQuery != "" {
			http.Redirect(w, r, "/", http.StatusSeeOther)
			return
		}
		w.Header().Set("Content-Type", contentType)
		w.Write(data)
	}
}

func (h *Http) path(data []byte) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Encoding", "gzip")
		w.Write(data)
	}
}

func (h *Http) cors(domain string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", domain)
		w.Header().Set("Access-Control-Allow-Methods", "GET")
		next.ServeHTTP(w, r)
	})
}
