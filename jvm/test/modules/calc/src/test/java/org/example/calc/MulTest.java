package org.example.calc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assumptions.assumeFalse;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIfSystemProperty;

class MulTest {
  @Test
  @Tag("multiply")
  void multiplies() {
    assertEquals(6, Calc.mul(2, 3));
  }

  @Test
  @DisabledIfSystemProperty(named = "fixture.disableNegation", matches = "true")
  void negates() {
    assumeFalse(Boolean.getBoolean("fixture.abortNegation"));
    assertEquals(-3, Calc.neg(3));
  }
}
