package fx

import (
	"bytes"
	_ "embed"
	"html/template"
)

//go:embed zero.html
var zero string

//go:embed pathless.js
var pathless template.JS

//go:embed input.js
var input template.JS

type Fx interface {
	Origin() []byte
}

type fx struct {
	output []byte
}

func NewFx(circuitURL string) Fx {
	origin := template.Must(template.New("").Parse(zero))
	var buf bytes.Buffer
	buf.Grow(len(zero) + len(pathless) + len(input) + len(circuitURL))
	if err := origin.Execute(&buf, struct {
		CIRCUIT  string
		PATHLESS template.JS
		INPUT    template.JS
	}{circuitURL, pathless, input}); err != nil {
		panic(err)
	}
	return &fx{output: buf.Bytes()}
}

func (f *fx) Origin() []byte {
	return f.output
}
