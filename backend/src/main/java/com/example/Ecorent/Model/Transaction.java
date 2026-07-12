package com.example.Ecorent.Model;

import com.example.Ecorent.Model.Status.PaymentStatus;
import com.example.Ecorent.Model.Status.RentalStatus;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class Transaction {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID transactionId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PaymentStatus paymentStatus = PaymentStatus.UNPAID;

    @Enumerated(EnumType.STRING)
    private RentalStatus rentalStatus = RentalStatus.PENDING_APPROVAL;

    @Column(updatable = false, nullable = false)
    @CreationTimestamp
    private LocalDateTime transactionTime;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "item_id")
    private Items item;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "borrower_id")
    private Users user;

    private LocalDateTime rentTime;

    private LocalDateTime returnTime;

    private BigDecimal totalCost;

    @Column(nullable = false)
    private Integer quantity = 1;

    // --- HIBERNATE SAFE EQUALS & HASHCODE ---
    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Transaction)) return false;
        Transaction that = (Transaction) o;
        return transactionId != null && transactionId.equals(that.getTransactionId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}