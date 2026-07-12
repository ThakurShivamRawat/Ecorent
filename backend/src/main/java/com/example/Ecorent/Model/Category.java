package com.example.Ecorent.Model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

@Entity
@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
public class Category {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID categoryId;

    private String categoryName;

    @Column(columnDefinition = "TEXT")
    private String categoryImageUrl;

    // --- HIBERNATE SAFE EQUALS & HASHCODE ---
    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Category)) return false;
        Category category = (Category) o;
        return categoryId != null && categoryId.equals(category.getCategoryId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}