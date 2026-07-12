package com.example.Ecorent.Model;

import com.example.Ecorent.Model.Status.AadhaarStatus;
import com.example.Ecorent.Model.Status.UserAccountStatus;
import com.example.Ecorent.Model.Status.UserRole;
import jakarta.persistence.*;
import lombok.*;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.*;

@Getter
@Setter
@Entity
@AllArgsConstructor
@NoArgsConstructor
public class Users implements UserDetails {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID userId;

    private String userFullName;

    @Column(unique = true)
    private String userAadhaar;

    @Column(nullable = false)
    private String userPassword;

    @Column(nullable = false)
    private java.time.LocalDate userDob;

    @Column(nullable = false)
    private String userCity;

    @Column(nullable = false)
    private String userState;

    // <-- NEW: Added Pincode field -->
    @Column(nullable = false, length = 6)
    private String userPincode;

    @Column(unique = true, nullable = false)
    private String phoneNumber;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AadhaarStatus verificationStatus = AadhaarStatus.NOT_VERIFIED;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "user_wishlist",
            joinColumns = @JoinColumn(name = "user_id", nullable = false),
            inverseJoinColumns = @JoinColumn(name = "item_id", nullable = false)
    )
    private Set<Items> wishListItems = new HashSet<>();

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private UserRole role = UserRole.ROLE_USER;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private UserAccountStatus accountStatus = UserAccountStatus.ACTIVE;

    @Override
    public @Nullable String getPassword() {
        return getUserPassword();
    }

    @Override
    public @NullMarked String getUsername() {
        return getPhoneNumber();
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority(this.role.name()));
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Users)) return false;
        Users users = (Users) o;
        return userId != null && userId.equals(users.getUserId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}