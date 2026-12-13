package org.example.calc;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

class MulTest {
  @Test
  @Tag("multiply")
  void multiplies() {
    assertEquals(6, Calc.mul(2, 3));
  }

  @Test
  void negates() {
    assertEquals(-3, Calc.neg(3));
  }
}
