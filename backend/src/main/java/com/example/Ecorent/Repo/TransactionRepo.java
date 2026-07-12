package com.example.Ecorent.Repo;

import com.example.Ecorent.Model.Transaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface TransactionRepo extends JpaRepository<Transaction, UUID> {

    @Query("SELECT t FROM Transaction t JOIN FETCH t.item i JOIN FETCH i.owner JOIN FETCH t.user WHERE t.user.userId = :userId")
    List<Transaction> findByUserUserId(@Param("userId") UUID userId);

    @Query("SELECT t FROM Transaction t JOIN FETCH t.item i JOIN FETCH i.owner JOIN FETCH t.user WHERE i.owner.userId = :ownerId")
    List<Transaction> findByItemOwnerUserId(@Param("ownerId") UUID ownerId);
}