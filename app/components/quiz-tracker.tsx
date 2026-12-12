"use client";
import { createContext } from "react";
import type { QuizBinding } from "../utils/quiz-progress";
export const QuizTracker = createContext<QuizBinding | null>(null);
