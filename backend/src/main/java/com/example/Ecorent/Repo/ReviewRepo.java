package com.example.Ecorent.Repo;

import com.example.Ecorent.Model.Review;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ReviewRepo extends JpaRepository<Review, UUID> {

    // REMOVED: findByRevieweeUserId method

    @Query("SELECT r FROM Review r JOIN FETCH r.reviewer JOIN FETCH r.item JOIN FETCH r.transaction WHERE r.reviewer.userId = :userId")
    List<Review> findByReviewerUserId(@Param("userId") UUID userId);

    @Query("SELECT r FROM Review r JOIN FETCH r.reviewer JOIN FETCH r.item JOIN FETCH r.transaction WHERE r.item.itemId = :itemId")
    List<Review> findByItemItemId(@Param("itemId") UUID itemId);

    boolean existsByReviewerUserIdAndTransactionTransactionId(UUID reviewerId, UUID transactionId);
}