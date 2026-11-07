package com.campushire.dto;

import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.OfferStatus;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public final class OfferDtos {

    private OfferDtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";

    /** publish=true makes the offer visible to the student straight away; otherwise it stays a private draft. */
    public record CreateRequest(
            @NotNull Long applicationId,
            @NotNull @DecimalMin(value = "0.01", message = "must be more than 0") @DecimalMax(value = "500", message = "must be at most 500 LPA") BigDecimal packageLpa,
            @NotBlank @Size(max = 120) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String designation,
            LocalDate joiningDate,
            @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String location,
            @Size(max = 4000) @Pattern(regexp = "^[^<>]*$", message = NO_HTML_MSG) String terms,
            Instant validUntil,
            boolean publish) {}

    public record UpdateRequest(
            @NotNull @DecimalMin(value = "0.01", message = "must be more than 0") @DecimalMax(value = "500", message = "must be at most 500 LPA") BigDecimal packageLpa,
            @NotBlank @Size(max = 120) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String designation,
            LocalDate joiningDate,
            @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String location,
            @Size(max = 4000) @Pattern(regexp = "^[^<>]*$", message = NO_HTML_MSG) String terms,
            Instant validUntil,
            boolean publish) {}

    public record RespondRequest(@NotNull Boolean accept) {}

    /**
     * One offer as shown to its viewer. studentEmail is only filled for the company and the placement office, never for the student.
     * allowedActions is a UI hint (the server enforces the rules): PUBLISH, EDIT, WITHDRAW for recruiters; ACCEPT, DECLINE for students.
     */
    public record OfferView(
            Long id, Long applicationId, String jobTitle, String companyName, String studentName, String studentEmail,
            BigDecimal packageLpa, String designation, LocalDate joiningDate, String location, String terms,
            OfferStatus status, Instant validUntil, Instant publishedAt, Instant respondedAt, Instant createdAt,
            ApplicationStatus applicationStatus, java.util.List<String> allowedActions) {

        public OfferView(Long id, Long applicationId, String jobTitle, String companyName, String studentName, String studentEmail,
                         BigDecimal packageLpa, String designation, LocalDate joiningDate, String location, String terms,
                         OfferStatus status, Instant validUntil, Instant publishedAt, Instant respondedAt, Instant createdAt,
                         ApplicationStatus applicationStatus) {
            this(id, applicationId, jobTitle, companyName, studentName, studentEmail, packageLpa, designation, joiningDate, location,
                    terms, status, validUntil, publishedAt, respondedAt, createdAt, applicationStatus, java.util.List.of());
        }

        public OfferView with(String email, java.util.List<String> actions) {
            return new OfferView(id, applicationId, jobTitle, companyName, studentName, email, packageLpa, designation, joiningDate,
                    location, terms, status, validUntil, publishedAt, respondedAt, createdAt, applicationStatus, actions);
        }
    }
}
