package com.example.Ecorent.Repo;

import com.example.Ecorent.Model.Users;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepo extends JpaRepository<Users, UUID> {

    // Spring automatically generates the SQL for this based on the naming convention!
    Optional<Users> findByPhoneNumber(String phoneNumber);

    // Removed findByUserId because findById(UUID id) is built-in to JpaRepository
}