package fx

import (
	"bytes"
	_ "embed"
	"html/template"
)

//go:embed zero.html
var origin string

//go:embed pathless.js
var pathless template.JS

//go:embed input.js
var input template.JS

var zero = template.Must(template.New("").Parse(origin))

func Pathless(path string) []byte {
	var buf bytes.Buffer
	buf.Grow(len(origin) + len(pathless) + len(input) + len(path))
	if err := zero.Execute(&buf, struct {
		PATH     string
		PATHLESS template.JS
		INPUT    template.JS
	}{path, pathless, input}); err != nil {
		panic(err)
	}
	return buf.Bytes()
}
