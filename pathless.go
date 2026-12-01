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
	origin string
}

func NewPathless(args ...string) *Pathless {
	origin, path := "*", "http://localhost:1001"
	switch len(args) {
	case 0:
	case 2:
		origin, path = "https://"+args[0], "https://"+args[1]
	default:
		panic(fmt.Sprintf("pathless.NewPathless: expected 0 or 2 arguments, got %d", len(args)))
	}
	z := zero.NewZero()
	f := fx.NewFx(path)
	return &Pathless{Zero: z, Fx: f, One: one.NewOne(z, f), origin: origin}
}

func (p *Pathless) Start() {
	go func() {
		if err := p.Pathless().ListenAndServe(); err != nil {
			panic(err)
		}
	}()
	if err := p.Path(p.origin).ListenAndServe(); err != nil {
		panic(err)
	}
}
