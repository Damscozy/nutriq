// Package nutrition holds macro arithmetic, energy/macro target calculation and hydration guidance (ADR-004).
package nutrition

import "math"

type Macros struct {
	Calories float64 `json:"calories"`
	ProteinG float64 `json:"protein_g"`
	CarbsG   float64 `json:"carbs_g"`
	FatG     float64 `json:"fat_g"`
}

func Round1(v float64) float64 { return math.Round(v*10) / 10 }

func (m Macros) Add(o Macros) Macros {
	return Macros{m.Calories + o.Calories, m.ProteinG + o.ProteinG, m.CarbsG + o.CarbsG, m.FatG + o.FatG}
}

func (m Macros) Sub(o Macros) Macros {
	return Macros{m.Calories - o.Calories, m.ProteinG - o.ProteinG, m.CarbsG - o.CarbsG, m.FatG - o.FatG}
}

func (m Macros) Scale(f float64) Macros {
	return Macros{m.Calories * f, m.ProteinG * f, m.CarbsG * f, m.FatG * f}
}

func (m Macros) Rounded() Macros {
	return Macros{Round1(m.Calories), Round1(m.ProteinG), Round1(m.CarbsG), Round1(m.FatG)}
}

// ForGrams computes macros for a portion from per-100 g values.
func ForGrams(per100 Macros, grams float64) Macros { return per100.Scale(grams / 100) }
