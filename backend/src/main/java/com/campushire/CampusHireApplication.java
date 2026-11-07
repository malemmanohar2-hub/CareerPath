package com.campushire;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class CampusHireApplication {
    public static void main(String[] args) {
        SpringApplication.run(CampusHireApplication.class, args);
    }
}
