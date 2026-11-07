package com.campushire.repository;

import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.StudentSkill;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudentSkillRepository extends JpaRepository<StudentSkill, StudentSkill.Id> {

    @Query("select new com.campushire.dto.StudentDtos$SkillResponse(s.id, s.name, s.category, ss.proficiency) "
            + "from StudentSkill ss, Skill s where ss.id.skillId = s.id and ss.id.studentId = :studentId order by s.name")
    List<SkillResponse> findViews(@Param("studentId") Long studentId);

    @Query("select count(ss) from StudentSkill ss where ss.id.studentId = :studentId")
    long countByStudent(@Param("studentId") Long studentId);

    @Query("select new com.campushire.dto.ReviewDtos$StudentSkillName(ss.id.studentId, s.name, ss.proficiency) "
            + "from StudentSkill ss, Skill s where ss.id.skillId = s.id and ss.id.studentId in :studentIds")
    List<com.campushire.dto.ReviewDtos.StudentSkillName> findNames(@Param("studentIds") java.util.Collection<Long> studentIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from StudentSkill ss where ss.id.studentId = :studentId")
    void deleteAllForStudent(@Param("studentId") Long studentId);
}
