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
	zero     string
	pathless template.JS
	input    template.JS
	output   []byte
}

func NewFx(path string) Fx {
	f := &fx{
		zero:     zero,
		pathless: pathless,
		input:    input,
	}
	zero := template.Must(template.New("").Parse(f.zero))
	var buf bytes.Buffer
	buf.Grow(len(f.zero) + len(f.pathless) + len(f.input) + len(path))
	if err := zero.Execute(&buf, struct {
		PATH     string
		PATHLESS template.JS
		INPUT    template.JS
	}{path, f.pathless, f.input}); err != nil {
		panic(err)
	}
	f.output = buf.Bytes()
	return f
}

func (f *fx) Origin() []byte {
	return f.output
}
