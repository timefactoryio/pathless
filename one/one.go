package one

import (
	"bytes"
	"compress/gzip"
	"net/http"
	"strings"

	"github.com/timefactoryio/pathless/fx"
	"github.com/timefactoryio/pathless/zero"
)

type One interface {
	Pathless() *http.Server
	Path(string) *http.Server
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

func (o *one) Path(domain string) *http.Server {
	mux := http.NewServeMux()
	mux.Handle("/{$}", o.frames())
	mux.Handle("/", o.public())
	return &http.Server{Addr: ":1001", Handler: o.cors(domain, mux)}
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

func (o *one) cors(domain string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", domain)
		w.Header().Set("Access-Control-Allow-Methods", "GET")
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
