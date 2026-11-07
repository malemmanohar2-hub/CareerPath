package com.campushire.repository;

import com.campushire.entity.Resource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ResourceRepository extends JpaRepository<Resource, Long> {

    @Query("select r from Resource r where (:category is null or r.category = :category) "
            + "and (:q is null or lower(r.title) like :q or lower(r.description) like :q) order by r.createdAt desc, r.id desc")
    Page<Resource> search(@Param("category") String category, @Param("q") String q, Pageable pageable);
}
