package one

import (
	"bytes"
	"compress/gzip"
	"net/http"
	"slices"
	"strings"

	"github.com/timefactoryio/pathless/fx"
	"github.com/timefactoryio/pathless/zero"
)

type One interface {
	Pathless() *http.Server
	Path(...string) *http.Server
}

type one struct {
	zero.Zero
	fx.Fx
}

func NewOne(z zero.Zero, f fx.Fx) One {
	return &one{Zero: z, Fx: f}
}

func (o *one) Pathless() *http.Server {
	data := zip(o.Origin())
	return &http.Server{
		Addr: ":1000",
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/" || r.URL.RawQuery != "" {
				http.Redirect(w, r, "/", http.StatusSeeOther)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Content-Encoding", "gzip")
			w.Write(data)
		}),
	}
}

func (o *one) Path(origins ...string) *http.Server {
	mux := http.NewServeMux()
	mux.Handle("GET /{$}", o.frames())
	mux.Handle("GET /", o.public())
	mux.Handle("POST /", o.post())
	return &http.Server{Addr: ":1001", Handler: cors(origins, mux)}
}

func (o *one) frames() http.HandlerFunc {
	data := zip(o.Frames().Encode())
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Encoding", "gzip")
		w.Write(data)
	}
}

func (o *one) public() http.HandlerFunc {
	entries := o.Output()
	output := make(map[string][]byte, len(entries))
	for _, entry := range entries {
		output[entry[0].Meta["name"]] = zip(entry.Encode())
	}
	return func(w http.ResponseWriter, r *http.Request) {
		data, ok := output[strings.TrimPrefix(r.URL.Path, "/")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Encoding", "gzip")
		w.Write(data)
	}
}

func (o *one) post() http.HandlerFunc {
	posts := o.Posts()
	return func(w http.ResponseWriter, r *http.Request) {
		route := r.URL.EscapedPath()
		var callback func()
		for _, post := range posts {
			if action := post[0]; action.Meta["name"] == route {
				callback = action.Callback
				break
			}
		}
		if callback == nil {
			http.NotFound(w, r)
			return
		}
		if r.URL.RawQuery != "" || r.URL.ForceQuery ||
			r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
			http.Error(w, "expected a POST with no query or body", http.StatusBadRequest)
			return
		}
		callback()
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
	}
}

func cors(origins []string, next http.Handler) http.Handler {
	allowedOrigins := slices.Clone(origins)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Origin")
		origins := r.Header.Values("Origin")
		if len(origins) == 1 && origins[0] != "" && slices.Contains(allowedOrigins, origins[0]) {
			w.Header().Set("Access-Control-Allow-Origin", origins[0])
			w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, POST")
		} else if r.Method == http.MethodPost && len(origins) != 0 {
			http.Error(w, "origin not allowed", http.StatusForbidden)
			return
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func zip(data []byte) []byte {
	var buf bytes.Buffer
	writer, err := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	if err != nil {
		panic(err)
	}
	if _, err := writer.Write(data); err != nil {
		panic(err)
	}
	if err := writer.Close(); err != nil {
		panic(err)
	}
	return buf.Bytes()
}
