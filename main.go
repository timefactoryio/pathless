package main

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"html/template"
	"net/http"
	"os"
)

func main() {
	fx := os.Getenv("FX")
	if fx == "" {
		fx = "http://localhost:1001"
	}
	pathless := os.Getenv("LISTEN_ADDR")
	if pathless == "" {
		pathless = ":1000"
	}
	if err := http.ListenAndServe(pathless, NewPathless(fx)); err != nil {
		panic(err)
	}
}

//go:embed zero/zero.html
var zeroHTML string

//go:embed zero/pathless.js
var pathlessJS template.JS

//go:embed zero/input.js
var inputJS template.JS

type Pathless struct {
	output []byte
}

func NewPathless(fx string) *Pathless {
	pathless := template.Must(template.New("").Parse(zeroHTML))
	var compressed bytes.Buffer
	writer, err := gzip.NewWriterLevel(&compressed, gzip.BestCompression)
	if err != nil {
		panic(err)
	}
	if err := pathless.Execute(writer, struct {
		FX       string
		PATHLESS template.JS
		INPUT    template.JS
	}{fx, pathlessJS, inputJS}); err != nil {
		panic(err)
	}
	if err := writer.Close(); err != nil {
		panic(err)
	}
	return &Pathless{output: compressed.Bytes()}
}

func (p *Pathless) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" || r.URL.RawQuery != "" {
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Encoding", "gzip")
	w.Write(p.output)
}
