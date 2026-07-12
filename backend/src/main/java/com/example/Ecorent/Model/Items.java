package com.example.Ecorent.Model;

import com.example.Ecorent.Model.Status.ItemStatus;
import jakarta.persistence.*;
import jakarta.validation.constraints.Min;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Getter
@Setter
@Entity
@AllArgsConstructor
@NoArgsConstructor
public class Items {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID itemId;

    @Column(nullable = false)
    private String itemName;

    @Column(columnDefinition = "TEXT")
    private String itemDescription;

    @Column(columnDefinition = "TEXT")
    private String imageURl;

    @ManyToOne
    @JoinColumn(name="owner_id")
    private Users owner;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ItemStatus status = ItemStatus.AVAILABLE;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name="item_categories",
            joinColumns = @JoinColumn(name="item_id",nullable = false),
            inverseJoinColumns =@JoinColumn(name="category_id",nullable = false)
    )
    private Set<Category> categorySet=new HashSet<>();

    @Column(nullable = false)
    private int itemQuantity;

    @Column(nullable = false)
    @Min(1)
    private BigDecimal pricePerDay;

    private BigDecimal securityDeposit;

    @Version
    private Long version;

    // --- HIBERNATE SAFE EQUALS & HASHCODE ---
    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Items)) return false;
        Items items = (Items) o;
        // Two entities are equal only if they have the same non-null Database ID
        return itemId != null && itemId.equals(items.getItemId());
    }

    @Override
    public int hashCode() {
        // Returns a constant hashcode to ensure Set behavior remains stable across Hibernate state changes
        return getClass().hashCode();
    }
}