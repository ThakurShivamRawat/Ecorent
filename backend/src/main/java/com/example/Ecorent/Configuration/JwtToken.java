package com.example.Ecorent.Configuration;


import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTVerifier;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.interfaces.DecodedJWT;
import com.example.Ecorent.Model.Users;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Date;

@Service
public class JwtToken{

    @Value("${app.security.jwt.secret}")
    private String secretKey;

    private Algorithm getAlgorithm(){
        return Algorithm.HMAC256(secretKey);
    }

    public String createToken(Users user){
        return JWT.create()
                .withSubject(user.getUserId().toString())
                .withIssuedAt(new Date())
                .withExpiresAt(new Date(System.currentTimeMillis() + 86400000))
                .sign(getAlgorithm());
    }

    public String tokenValidation(String token)
    {
        JWTVerifier jwtVerifier=JWT.require(getAlgorithm()).build();

        DecodedJWT decodedJWT= jwtVerifier.verify(token);

        return decodedJWT.getSubject();
    }
}
