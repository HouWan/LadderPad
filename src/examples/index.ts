import { Builder, type Lesson } from "./builder";
import { motors } from "./motors";
import { basic, skills } from "./basic";
import { advanced } from "./advanced";
export const categories: Record<string, string> = {
  A: "电机控制",
  B: "定时控制",
  C: "计数控制",
  D: "顺序控制",
  E: "液位与数值",
  F: "综合实训",
  G: "编程技巧",
};
export const lessons = [...motors, ...basic, ...advanced, ...skills];
export function createExample(item: Lesson, align = false) {
  return new Builder(item, align).finish();
}
