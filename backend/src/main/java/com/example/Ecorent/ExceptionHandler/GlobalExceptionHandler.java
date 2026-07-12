package com.example.Ecorent.ExceptionHandler;

import jakarta.persistence.EntityNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    // Helper method to keep response format consistent for the Frontend
    private Map<String, Object> createErrorBody(String message, String error, HttpStatus status, HttpServletRequest request) {
        Map<String, Object> body = new HashMap<>();
        body.put("timestamp", LocalDateTime.now());
        body.put("status", status.value());
        body.put("error", error);
        body.put("message", message);
        body.put("path", request.getRequestURI());
        return body;
    }

    // 1. Handle Optimistic Locking (Final failure after all retries)
    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<Map<String, Object>> handleConflict(ObjectOptimisticLockingFailureException ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(
                "Inventory has changed since you last looked. Please refresh your screen and try again.",
                "Conflict Detected",
                HttpStatus.CONFLICT,
                request
        ), HttpStatus.CONFLICT);
    }

    // 2. Handle Type Mismatches (e.g., passing "abc" as a UUID)
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> handleTypeMismatch(MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        String message = String.format("The parameter '%s' should be of type %s", ex.getName(), ex.getRequiredType().getSimpleName());
        return new ResponseEntity<>(createErrorBody(message, "Invalid Parameter Type", HttpStatus.BAD_REQUEST, request), HttpStatus.BAD_REQUEST);
    }

    // 3. Validation errors for RequestBody
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidationException(MethodArgumentNotValidException ex, HttpServletRequest request) {
        Map<String, String> fieldErrors = new HashMap<>();
        ex.getBindingResult().getFieldErrors().forEach(error -> fieldErrors.put(error.getField(), error.getDefaultMessage()));

        Map<String, Object> body = createErrorBody("Validation failed for one or more fields", "Validation Error", HttpStatus.BAD_REQUEST, request);
        body.put("fieldErrors", fieldErrors);

        return ResponseEntity.badRequest().body(body);
    }

    // 4. Validation errors for PathVariables or RequestParams
    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<Map<String, Object>> handleConstraintViolationException(ConstraintViolationException ex, HttpServletRequest request) {
        Map<String, String> fieldErrors = new HashMap<>();
        ex.getConstraintViolations().forEach(violation ->
                fieldErrors.put(violation.getPropertyPath().toString(), violation.getMessage()));

        Map<String, Object> body = createErrorBody("Validation failed for one or more parameters", "Constraint Violation", HttpStatus.BAD_REQUEST, request);
        body.put("fieldErrors", fieldErrors);

        return ResponseEntity.badRequest().body(body);
    }

    // 5. Handle Admin Panel Access Denied
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> handleAccessDeniedException(AccessDeniedException ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(
                "Access Denied: You do not have permission to perform this action.",
                "Forbidden",
                HttpStatus.FORBIDDEN,
                request
        ), HttpStatus.FORBIDDEN);
    }

    // 6. Handle URL Typos (404)
    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNoResourceFoundException(NoResourceFoundException ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(
                "The endpoint you are looking for does not exist.",
                "Not Found",
                HttpStatus.NOT_FOUND,
                request
        ), HttpStatus.NOT_FOUND);
    }

    // 7. Standardized Data Integrity Response
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> handleDataIntegrityViolationException(DataIntegrityViolationException ex, HttpServletRequest request) {
        String errorMessage = ex.getMostSpecificCause().getMessage();
        String message = "A duplicate entry has been detected";

        if (errorMessage.contains("phone_number")) {
            message = "Phone number already exists";
        } else if (errorMessage.contains("user_aadhaar")) {
            message = "Aadhaar already exists";
        } else if (errorMessage.contains("transaction_id")) {
            message = "A review for this transaction already exists";
        }

        return new ResponseEntity<>(createErrorBody(message, "Data Integrity Violation", HttpStatus.CONFLICT, request), HttpStatus.CONFLICT);
    }

    // 8. Standardized Login Failure Response
    @ExceptionHandler(BadCredentialsException.class)
    public ResponseEntity<Map<String, Object>> handleBadCredentialsException(BadCredentialsException ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(ex.getMessage(), "Unauthorized", HttpStatus.UNAUTHORIZED, request), HttpStatus.UNAUTHORIZED);
    }

    // 9. Standardized Not Found Response
    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<Map<String, Object>> handleEntityNotFoundException(EntityNotFoundException ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(ex.getMessage(), "Not Found", HttpStatus.NOT_FOUND, request), HttpStatus.NOT_FOUND);
    }

    // 10. NEW: Handle Business Logic State Conflicts (Like Category Deletion)
    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, Object>> handleIllegalStateException(IllegalStateException ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(
                ex.getMessage(),
                "Conflict",
                HttpStatus.CONFLICT,
                request
        ), HttpStatus.CONFLICT);
    }

    // 11. Standardized Global Fallback (Now safely catches NPEs and returns 500)
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleException(Exception ex, HttpServletRequest request) {
        return new ResponseEntity<>(createErrorBody(
                "An unexpected server error occurred. Please contact support if the issue persists.",
                "Internal Server Error",
                HttpStatus.INTERNAL_SERVER_ERROR,
                request
        ), HttpStatus.INTERNAL_SERVER_ERROR);
    }
}