package com.campushire.repository;

import com.campushire.entity.ApplicationHistory;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ApplicationHistoryRepository extends JpaRepository<ApplicationHistory, Long> {
    List<ApplicationHistory> findByApplicationIdInOrderByChangedAtAscIdAsc(Collection<Long> applicationIds);
}
