package mealplans

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/nutrition"
)

// Contract shapes (packages/api-contracts/contract.md: MealItem, Meal, MealPlanSummary, MealPlan).

type MealItem struct {
	ID                 uuid.UUID        `json:"id"`
	FoodID             uuid.UUID        `json:"food_id"`
	FoodName           string           `json:"food_name"`
	Grams              float64          `json:"grams"`
	HouseholdMeasure   *string          `json:"household_measure"`
	Macros             nutrition.Macros `json:"macros"`
	PriceEstimate      *float64         `json:"price_estimate"`
	VerificationStatus string           `json:"verification_status"`
}

type Meal struct {
	ID                   uuid.UUID        `json:"id"`
	PlanID               uuid.UUID        `json:"plan_id"`
	Date                 string           `json:"date"`
	Slot                 string           `json:"slot"`
	CustomLabel          *string          `json:"custom_label"`
	ScheduledTime        string           `json:"scheduled_time"`
	Name                 string           `json:"name"`
	Description          string           `json:"description"`
	ImageURL             *string          `json:"image_url"`
	Instructions         []string         `json:"instructions"`
	PrepMinutes          *int32           `json:"prep_minutes"`
	Items                []MealItem       `json:"items"`
	Totals               nutrition.Macros `json:"totals"`
	EstimatedCost        *float64         `json:"estimated_cost"`
	Currency             string           `json:"currency"`
	Status               string           `json:"status"`
	CompletedAt          *time.Time       `json:"completed_at"`
	ReviewStatus         string           `json:"review_status"`
	RecommendationReason *string          `json:"recommendation_reason"`
	IsFavourite          bool             `json:"is_favourite"`
	UpdatedAt            time.Time        `json:"updated_at"`
}

type PlanSummary struct {
	ID          uuid.UUID  `json:"id"`
	Title       string     `json:"title"`
	Status      string     `json:"status"`
	Period      string     `json:"period"`
	StartDate   string     `json:"start_date"`
	EndDate     string     `json:"end_date"`
	Source      string     `json:"source"`
	CreatedAt   time.Time  `json:"created_at"`
	ActivatedAt *time.Time `json:"activated_at"`
}

type PlanDay struct {
	Date   string           `json:"date"`
	Totals nutrition.Macros `json:"totals"`
	Meals  []Meal           `json:"meals"`
}

type Plan struct {
	PlanSummary
	Targets    nutrition.Targets `json:"targets"`
	Validation *Validation       `json:"validation"`
	Days       []PlanDay         `json:"days"`
}

func Summary(p db.MealPlan) PlanSummary {
	return PlanSummary{ID: p.ID, Title: p.Title, Status: p.Status, Period: p.Period,
		StartDate: p.StartDate.Format(time.DateOnly), EndDate: p.EndDate.Format(time.DateOnly), Source: p.Source,
		CreatedAt: p.CreatedAt.UTC(), ActivatedAt: utcPtr(p.ActivatedAt)}
}

func utcPtr(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}

// BuildMeal converts a stored meal with its items into the contract shape.
func BuildMeal(m db.Meal, items []db.MealItem, foodByID map[uuid.UUID]db.Food, currency string) Meal {
	out := Meal{ID: m.ID, PlanID: m.PlanID, Date: m.Date.Format(time.DateOnly), Slot: m.Slot, CustomLabel: m.CustomLabel,
		ScheduledTime: m.ScheduledTime, Name: m.Name, Description: m.Description, ImageURL: m.ImageUrl,
		Instructions: m.Instructions, PrepMinutes: m.PrepMinutes, Items: []MealItem{}, Currency: currency,
		Status: m.Status, CompletedAt: utcPtr(m.CompletedAt), ReviewStatus: m.ReviewStatus,
		RecommendationReason: m.RecommendationReason, IsFavourite: m.IsFavourite, UpdatedAt: m.UpdatedAt.UTC()}
	if out.Instructions == nil {
		out.Instructions = []string{}
	}
	var total nutrition.Macros
	cost, priced := 0.0, false
	for _, it := range items {
		f := foodByID[it.FoodID]
		mac := nutrition.ForGrams(foods.Per100Macros(f), it.Grams)
		total = total.Add(mac)
		var price *float64
		if f.PriceCurrency != nil && *f.PriceCurrency == currency {
			price = foods.PriceFor(f, it.Grams)
		}
		if price != nil {
			cost += *price
			priced = true
		}
		out.Items = append(out.Items, MealItem{ID: it.ID, FoodID: it.FoodID, FoodName: f.Name, Grams: it.Grams,
			HouseholdMeasure: it.HouseholdMeasure, Macros: mac.Rounded(), PriceEstimate: price, VerificationStatus: f.VerificationStatus})
	}
	out.Totals = total.Rounded()
	if priced {
		c := nutrition.Round1(cost)
		out.EstimatedCost = &c
	}
	return out
}

func decodeTargets(raw json.RawMessage) nutrition.Targets {
	var t nutrition.Targets
	_ = json.Unmarshal(raw, &t)
	if t.Notes == nil {
		t.Notes = []string{}
	}
	t.Complete = t.Method != "" && t.Method != "incomplete_profile" && t.Calories > 0
	return t
}

func decodeValidation(raw json.RawMessage) *Validation {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	var v Validation
	if json.Unmarshal(raw, &v) != nil {
		return nil
	}
	if v.Issues == nil {
		v.Issues = []Issue{}
	}
	return &v
}
