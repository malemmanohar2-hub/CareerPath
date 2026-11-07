package com.campushire.repository;

import com.campushire.entity.ExamOption;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExamOptionRepository extends JpaRepository<ExamOption, Long> {

    List<ExamOption> findByQuestionIdInOrderByPositionAscIdAsc(Collection<Long> questionIds);
}
