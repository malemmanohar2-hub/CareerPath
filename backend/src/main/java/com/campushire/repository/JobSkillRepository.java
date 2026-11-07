package com.campushire.repository;

import com.campushire.dto.JobDtos.JobSkillView;
import com.campushire.entity.JobSkill;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JobSkillRepository extends JpaRepository<JobSkill, JobSkill.Id> {

    @Query("select new com.campushire.dto.JobDtos$JobSkillView(js.id.jobId, s.name, js.required) "
            + "from JobSkill js, Skill s where js.id.skillId = s.id and js.id.jobId in :jobIds order by s.name")
    List<JobSkillView> findViews(@Param("jobIds") Collection<Long> jobIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from JobSkill js where js.id.jobId = :jobId")
    void deleteAllForJob(@Param("jobId") Long jobId);
}
