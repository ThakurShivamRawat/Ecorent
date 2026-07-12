package com.example.Ecorent.Configuration;

import com.example.Ecorent.Model.Status.UserAccountStatus;
import com.example.Ecorent.Model.Users;
import com.example.Ecorent.Services.AuthService;
import com.example.Ecorent.Services.UserService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.NullMarked;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class JwtFilter extends OncePerRequestFilter {

    private final JwtToken jwtToken;
    private final UserService userService;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        final String header = request.getHeader("Authorization");

        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        final String jwt = header.substring(7);

        try {
            String subject = jwtToken.tokenValidation(jwt);

            if (subject != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                UUID uuid = UUID.fromString(subject);

                // Fetch the real User entity from the DB
                Users user = userService.loadUserById(uuid);

                // CRITICAL CHECK: If user was deleted/banned, stop them here!
                if (user.getAccountStatus() == UserAccountStatus.DELETED) {
                    response.sendError(HttpServletResponse.SC_FORBIDDEN, "Account is deactivated");
                    return;
                }

                // user.getAuthorities() now correctly returns [ROLE_USER] or [ROLE_ADMIN]
                UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                        user,
                        null,
                        user.getAuthorities()
                );

                authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authToken);
            }
        } catch (Exception e) {
            // Log it for your own debugging, but don't crash the app
            System.err.println("JWT Validation Failed: " + e.getMessage());
        }

        filterChain.doFilter(request, response);
    }
}