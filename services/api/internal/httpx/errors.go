// Package httpx holds the JSON envelope, error model and request decoding shared by all handlers.
package httpx

import (
	"errors"
	"fmt"
	"net/http"
)

// Stable error codes from packages/api-contracts/contract.md.
const (
	CodeValidation          = "VALIDATION_FAILED"
	CodeUnauthenticated     = "UNAUTHENTICATED"
	CodeTokenExpired        = "TOKEN_EXPIRED"
	CodeInvalidCredentials  = "INVALID_CREDENTIALS"
	CodeEmailNotVerified    = "EMAIL_NOT_VERIFIED"
	CodeForbidden           = "FORBIDDEN"
	CodeNotFound            = "NOT_FOUND"
	CodeConflict            = "CONFLICT"
	CodeEmailTaken          = "EMAIL_TAKEN"
	CodeAccountDisabled     = "ACCOUNT_DISABLED"
	CodePasswordChange      = "PASSWORD_CHANGE_REQUIRED"
	CodeTempPasswordExpired = "TEMP_PASSWORD_EXPIRED"
	CodeFeatureDisabled     = "FEATURE_DISABLED"
	CodeNotConfigured       = "NOT_CONFIGURED"
	CodeServiceUnavailable  = "SERVICE_UNAVAILABLE"
	CodePlanNotReady        = "PLAN_NOT_READY"
	CodePlanNeedsRevalidate = "PLAN_NEEDS_REVALIDATION"
	CodeRateLimited         = "RATE_LIMITED"
	CodeAINotConfigured     = "AI_NOT_CONFIGURED"
	CodeAIUnavailable       = "AI_UNAVAILABLE"
	CodeAIOutputInvalid     = "AI_OUTPUT_INVALID"
	CodeNotImplemented      = "NOT_IMPLEMENTED"
	CodePremiumRequired     = "PREMIUM_REQUIRED"
	CodeAILimitReached      = "AI_LIMIT_REACHED"
	CodeInternal            = "INTERNAL"
)

// Error is a user-safe application error. Message must never contain internals.
type Error struct {
	Status  int
	Code    string
	Message string
	Details map[string]string
	cause   error
}

func (e *Error) Error() string {
	if e.cause != nil {
		return fmt.Sprintf("%s: %s: %v", e.Code, e.Message, e.cause)
	}
	return e.Code + ": " + e.Message
}

func (e *Error) Unwrap() error { return e.cause }

func NewError(status int, code, msg string) *Error {
	return &Error{Status: status, Code: code, Message: msg}
}

func (e *Error) WithDetails(d map[string]string) *Error {
	cp := *e
	cp.Details = d
	return &cp
}

func (e *Error) Wrap(cause error) *Error {
	cp := *e
	cp.cause = cause
	return &cp
}

func Validation(details map[string]string) *Error {
	return &Error{Status: http.StatusUnprocessableEntity, Code: CodeValidation, Message: "Some fields are invalid.", Details: details}
}

func BadRequest(msg string) *Error {
	return &Error{Status: http.StatusBadRequest, Code: CodeValidation, Message: msg}
}

var (
	ErrNotFound        = NewError(http.StatusNotFound, CodeNotFound, "Not found.")
	ErrUnauthenticated = NewError(http.StatusUnauthorized, CodeUnauthenticated, "Authentication required.")
	ErrForbidden       = NewError(http.StatusForbidden, CodeForbidden, "You do not have access to this resource.")
	ErrInternal        = NewError(http.StatusInternalServerError, CodeInternal, "Something went wrong. Please try again.")
	ErrConflict        = NewError(http.StatusConflict, CodeConflict, "The resource was modified. Please refresh and retry.")
)

// AsError converts any error to a safe *Error (unknown errors become INTERNAL).
func AsError(err error) *Error {
	var e *Error
	if errors.As(err, &e) {
		return e
	}
	return ErrInternal.Wrap(err)
}
