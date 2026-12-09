package pathless

import (
	"fmt"

	"github.com/timefactoryio/pathless/fx"
	"github.com/timefactoryio/pathless/one"
	"github.com/timefactoryio/pathless/zero"
)

type Pathless struct {
	zero.Zero
	fx.Fx
	one.One
	origins []string
}

func NewPathless(args ...string) *Pathless {
	var origins []string
	var circuitURL string
	switch len(args) {
	case 0:
		origins = []string{"http://localhost:1000", "http://127.0.0.1:1000"}
	case 2:
		origins = []string{"https://" + args[0]}
		circuitURL = "https://" + args[1]
	default:
		panic(fmt.Sprintf("pathless.NewPathless: expected 0 or 2 arguments, got %d", len(args)))
	}
	z := zero.NewZero()
	f := fx.NewFx(circuitURL)
	return &Pathless{Zero: z, Fx: f, One: one.NewOne(z, f), origins: origins}
}

func (p *Pathless) Start() {
	go func() {
		if err := p.Pathless().ListenAndServe(); err != nil {
			panic(err)
		}
	}()
	if err := p.Path(p.origins...).ListenAndServe(); err != nil {
		panic(err)
	}
}
