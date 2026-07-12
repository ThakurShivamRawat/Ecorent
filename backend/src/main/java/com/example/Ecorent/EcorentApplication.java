package com.example.Ecorent;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.retry.annotation.EnableRetry;

@SpringBootApplication
@EnableRetry
public class EcorentApplication {

	static void main(String[] args) {

		SpringApplication.run(EcorentApplication.class, args);

	}
}
