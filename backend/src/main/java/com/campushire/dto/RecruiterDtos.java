package com.campushire.dto;

import com.campushire.entity.enums.CompanyStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class RecruiterDtos {

    private RecruiterDtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";

    public record CompanyResponse(Long id, String name, String website, String emailDomain, String industry,
                                  String sizeRange, String headquarters, String description,
                                  CompanyStatus status, String reviewRemarks, Instant reviewedAt) {}

    public record RecruiterProfileResponse(Long id, String fullName, String email, String phone, String designation,
                                           boolean emailVerified, CompanyResponse company, boolean canPostJobs,
                                           List<String> onboardingSteps) {}

    public record UpdateRecruiterRequest(
            @NotBlank @Size(min = 2, max = 120) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String fullName,
            @Pattern(regexp = "^$|^[+]?[0-9 ()-]{7,20}$", message = "must be a valid phone number") String phone,
            @NotBlank @Size(max = 100) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String designation) {}

    /** The company name and e-mail domain are identity fields and can only be changed by the placement office. */
    public record UpdateCompanyRequest(
            @NotBlank @Size(max = 255) @Pattern(regexp = "^https?://[^\\s<>]+$", message = "must start with http:// or https://") String website,
            @Size(max = 100) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String industry,
            @Size(max = 40) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String sizeRange,
            @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String headquarters,
            @Size(max = 3000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description) {}

    public record DocumentResponse(Long id, String documentType, String originalFilename, String status,
                                   String reviewRemarks, Instant submittedAt) {}
}
