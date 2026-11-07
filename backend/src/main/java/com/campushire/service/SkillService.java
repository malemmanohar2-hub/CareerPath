package com.campushire.service;

import com.campushire.entity.Skill;
import com.campushire.exception.ApiException;
import com.campushire.repository.SkillRepository;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Finds a skill in the shared catalogue by name (case-insensitive) or adds it. */
@Service
@RequiredArgsConstructor
public class SkillService {

    private static final Pattern NAME = Pattern.compile("^[A-Za-z0-9 .+#/&()-]{1,80}$");

    private final SkillRepository skills;

    public Skill resolve(String rawName, String field) {
        String name = rawName.trim().replaceAll("\\s+", " ");
        if (!NAME.matcher(name).matches()) {
            throw ApiException.badRequest("Skill \"" + name + "\" contains unsupported characters.", field);
        }
        return skills.findByNameIgnoreCase(name).orElseGet(() -> {
            Skill s = new Skill();
            s.setName(name);
            return skills.save(s);
        });
    }
}
