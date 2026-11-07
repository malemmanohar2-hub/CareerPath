package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import com.campushire.service.QuestionBankService.BankOption;
import com.campushire.service.QuestionBankService.BankQuestion;
import java.util.List;
import org.junit.jupiter.api.Test;

class QuestionBankDuplicateTest {

    private static BankQuestion sentence(String id, String... labels) {
        return new BankQuestion(id, "Verbal Ability", "Sentence Correction", "HARD", "SINGLE", 2, "Choose the grammatically correct sentence.",
                List.of(new BankOption(labels[0], true), new BankOption(labels[1], false)), "e");
    }

    @Test
    void questionsThatShareAStemButHaveDifferentOptionsAreDifferentQuestions() {
        assertNotEquals(QuestionBankService.sameQuestionKey(sentence("A", "He goes home.", "He go home.")),
                QuestionBankService.sameQuestionKey(sentence("B", "She does it.", "She do it.")));
    }

    @Test
    void theSameQuestionIsRecognisedWhateverTheOrderOrSpacingOfItsOptions() {
        assertEquals(QuestionBankService.sameQuestionKey(sentence("A", "He goes home.", "He go home.")),
                QuestionBankService.sameQuestionKey(sentence("B", " HE GOES HOME. ", "he go home.")));
        assertEquals(QuestionBankService.sameQuestionKey(sentence("A", "He goes home.", "He go home.")),
                QuestionBankService.sameQuestionKey(sentence("B", "He go home.", "He goes home.")));
    }
}
