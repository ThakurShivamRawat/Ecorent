package com.example.Ecorent.Repo;

import com.example.Ecorent.Model.Category;
import com.example.Ecorent.Model.Items;
import com.example.Ecorent.Model.Status.ItemStatus;
import com.example.Ecorent.Model.Status.UserAccountStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ItemRepo extends JpaRepository<Items, UUID>, JpaSpecificationExecutor<Items> {

    Items findByItemId(UUID itemId);

    List<Items> findByOwnerUserId(UUID userId);

    List<Items> findByOwnerUserIdAndOwnerAccountStatus(UUID userId, UserAccountStatus accountStatus);

    List<Items> findAllByStatusAndOwnerAccountStatus(ItemStatus itemStatus, UserAccountStatus accountStatus);

    long countByCategorySetContaining(Category category);

    // --- WISHLIST FIX: Filters out DELETED items to prevent ghosts ---
    @Query("SELECT i FROM Users u JOIN u.wishListItems i JOIN FETCH i.owner LEFT JOIN FETCH i.categorySet WHERE u.userId = :userId AND i.status != 'DELETED'")
    List<Items> findWishlistItemsByUserId(@Param("userId") UUID userId);
}