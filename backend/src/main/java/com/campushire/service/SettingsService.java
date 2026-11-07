package com.campushire.service;

import com.campushire.dto.Phase9Dtos.PublicSettings;
import com.campushire.dto.Phase9Dtos.SettingView;
import com.campushire.entity.SystemSetting;
import com.campushire.exception.ApiException;
import com.campushire.repository.SystemSettingRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * System settings the application really uses. Each key is defined here with a type, a default and limits; only these keys
 * can be read or changed, so a stray row in the table can never affect behaviour. Only overrides are stored.
 */
@Service
@RequiredArgsConstructor
public class SettingsService {

    public static final String STUDENT_REGISTRATION = "registration.students.open";
    public static final String RECRUITER_REGISTRATION = "registration.recruiters.open";
    public static final String MAX_APPLICATIONS = "applications.max_per_student";
    public static final String INSTITUTION = "institution.name";
    public static final String SEASON = "placement.season";
    public static final String BANNER = "site.banner";

    private record Def(String key, String label, String description, String type, String def, Integer min, Integer max) {}

    private static final Map<String, Def> DEFS = new LinkedHashMap<>();

    static {
        add(new Def(INSTITUTION, "Institution name", "Shown in the app header and in emails.", "TEXT", "CampusHire", 1, 80));
        add(new Def(SEASON, "Placement season", "For example 2026-27. Shown on dashboards.", "TEXT", "", 0, 20));
        add(new Def(BANNER, "Site-wide notice", "A short message shown at the top of every page for everyone. Leave empty for none.", "TEXT", "", 0, 300));
        add(new Def(STUDENT_REGISTRATION, "Student registration open", "When off, new students cannot sign up. Existing accounts are not affected.", "BOOLEAN", "true", null, null));
        add(new Def(RECRUITER_REGISTRATION, "Recruiter registration open", "When off, new companies cannot register. Existing accounts are not affected.", "BOOLEAN", "true", null, null));
        add(new Def(MAX_APPLICATIONS, "Maximum applications per student", "How many applications one student may have at the same time. 0 means no limit.", "INT", "0", 0, 100));
    }

    private static void add(Def d) {
        DEFS.put(d.key(), d);
    }

    private final SystemSettingRepository repo;

    // ------------------------------------------------------------------ reading

    @Transactional(readOnly = true)
    public String text(String key) {
        Def d = def(key);
        return repo.findById(key).map(SystemSetting::getValue).orElse(d.def());
    }

    public boolean bool(String key) {
        return Boolean.parseBoolean(text(key));
    }

    public int integer(String key) {
        try {
            return Integer.parseInt(text(key).trim());
        } catch (NumberFormatException e) {
            return Integer.parseInt(def(key).def());
        }
    }

    @Transactional(readOnly = true)
    public PublicSettings publicSettings() {
        return new PublicSettings(text(INSTITUTION), text(SEASON), text(BANNER), bool(STUDENT_REGISTRATION), bool(RECRUITER_REGISTRATION));
    }

    @Transactional(readOnly = true)
    public List<SettingView> all() {
        Map<String, String> stored = new LinkedHashMap<>();
        repo.findAll().forEach(s -> stored.put(s.getKey(), s.getValue()));
        List<SettingView> out = new ArrayList<>();
        for (Def d : DEFS.values()) {
            out.add(new SettingView(d.key(), d.label(), d.description(), d.type(), stored.getOrDefault(d.key(), d.def()), d.def(),
                    d.min(), d.max(), stored.containsKey(d.key())));
        }
        return out;
    }

    // ------------------------------------------------------------------ writing

    /** Validates every value first and saves nothing if any is wrong. Returns the keys that actually changed. */
    @Transactional
    public List<String> update(Long adminId, Map<String, String> values, AuditService audit) {
        Map<String, String> clean = new LinkedHashMap<>();
        for (Map.Entry<String, String> e : values.entrySet()) {
            Def d = DEFS.get(e.getKey());
            if (d == null) {
                throw ApiException.badRequest("Unknown setting: " + e.getKey(), "values");
            }
            clean.put(d.key(), validate(d, e.getValue()));
        }
        List<String> changed = new ArrayList<>();
        for (Map.Entry<String, String> e : clean.entrySet()) {
            Def d = DEFS.get(e.getKey());
            String current = text(d.key());
            if (current.equals(e.getValue())) {
                continue;
            }
            if (e.getValue().equals(d.def())) {
                repo.findById(d.key()).ifPresent(repo::delete); // back to the default: store nothing
            } else {
                SystemSetting s = repo.findById(d.key()).orElseGet(() -> {
                    SystemSetting n = new SystemSetting();
                    n.setKey(d.key());
                    return n;
                });
                s.setValue(e.getValue());
                repo.save(s);
            }
            changed.add(d.key());
        }
        repo.flush();
        if (!changed.isEmpty()) {
            audit.log(adminId, "SETTINGS_UPDATED", "SETTING", null, null);
        }
        return changed;
    }

    private static String validate(Def d, String raw) {
        String v = raw == null ? "" : raw.trim();
        switch (d.type()) {
            case "BOOLEAN" -> {
                if (!v.equals("true") && !v.equals("false")) {
                    throw ApiException.badRequest(d.label() + " must be true or false.", "values");
                }
            }
            case "INT" -> {
                int n;
                try {
                    n = Integer.parseInt(v);
                } catch (NumberFormatException e) {
                    throw ApiException.badRequest(d.label() + " must be a whole number.", "values");
                }
                if (n < d.min() || n > d.max()) {
                    throw ApiException.badRequest(d.label() + " must be between " + d.min() + " and " + d.max() + ".", "values");
                }
            }
            default -> {
                if (v.length() < d.min() || v.length() > d.max()) {
                    throw ApiException.badRequest(d.label() + (d.min() > 0 ? " must be between " + d.min() + " and " + d.max() + " characters." : " can be at most " + d.max() + " characters."), "values");
                }
                if (v.indexOf('<') >= 0 || v.indexOf('>') >= 0) {
                    throw ApiException.badRequest(d.label() + " must not contain < or >.", "values");
                }
            }
        }
        return v;
    }

    private static Def def(String key) {
        Def d = DEFS.get(key);
        if (d == null) {
            throw new IllegalArgumentException("Unknown setting " + key);
        }
        return d;
    }
}
