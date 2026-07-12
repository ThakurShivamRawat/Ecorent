package com.example.Ecorent.Controller;

import com.example.Ecorent.DTOs.TransactionDTO;
import com.example.Ecorent.DTOs.TransactionRequestDTO;
import com.example.Ecorent.Services.TransactionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/transactions")
@RequiredArgsConstructor
public class TransactionController {

    private final TransactionService transactionService;

    @PostMapping("/rent")
    public ResponseEntity<TransactionDTO> rent(@Valid @RequestBody TransactionRequestDTO req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(transactionService.initiateRental(req));
    }

    @PatchMapping("/{id}/pay")
    public ResponseEntity<TransactionDTO> confirmPayment(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.confirmPayment(id));
    }

    @PatchMapping("/{id}/activate")
    public ResponseEntity<TransactionDTO> activateRental(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.activateRental(id));
    }

    @PatchMapping("/{id}/return")
    public ResponseEntity<TransactionDTO> returnRental(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.returnRental(id));
    }

    // --- NEW: Replaced Restock with Finalize Return ---
    @PatchMapping("/{id}/finalize")
    public ResponseEntity<TransactionDTO> finalizeReturn(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "false") boolean isDamaged) {
        return ResponseEntity.ok(transactionService.finalizeReturn(id, isDamaged));
    }

    @PatchMapping("/{id}/approve")
    public ResponseEntity<TransactionDTO> approveRental(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.approveRental(id));
    }

    @PatchMapping("/{id}/reject")
    public ResponseEntity<TransactionDTO> rejectRental(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.rejectRental(id));
    }

    @PatchMapping("/{id}/cancel")
    public ResponseEntity<TransactionDTO> cancelUnpaidRental(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.cancelUnpaidRental(id));
    }

    @GetMapping("/history")
    public ResponseEntity<List<TransactionDTO>> getHistory() {
        return ResponseEntity.ok(transactionService.getHistory());
    }

    @GetMapping("/owner-requests")
    public ResponseEntity<List<TransactionDTO>> getOwnerRequests() {
        return ResponseEntity.ok(transactionService.getOwnerRequests());
    }

    @PatchMapping("/{id}/cancel-borrower")
    public ResponseEntity<TransactionDTO> cancelMyRequest(@PathVariable UUID id) {
        return ResponseEntity.ok(transactionService.cancelMyRequest(id));
    }
}