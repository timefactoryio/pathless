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

func NewFx(path string) Fx {
	origin := template.Must(template.New("").Parse(zero))
	var buf bytes.Buffer
	buf.Grow(len(zero) + len(pathless) + len(input) + len(path))
	if err := origin.Execute(&buf, struct {
		PATH     string
		PATHLESS template.JS
		INPUT    template.JS
	}{path, pathless, input}); err != nil {
		panic(err)
	}
	return &fx{output: buf.Bytes()}
}

func (f *fx) Origin() []byte {
	return f.output
}
