package com.campushire.repository;

import com.campushire.entity.InterviewFeedback;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InterviewFeedbackRepository extends JpaRepository<InterviewFeedback, Long> {
    List<InterviewFeedback> findByInterviewIdIn(Collection<Long> interviewIds);

    boolean existsByInterviewIdAndReviewerId(Long interviewId, Long reviewerId);
}
