import {prisma} from "../db/index.js";
import {startOfTodayUTC} from "../lib/dates.js";

export const logMeal = async (description: string, kcal: number, protein: number, carbs: number, fat: number, user: string) => {
    const meal = await prisma.meal.create({data: {description, kcal, protein, carbs, fat, user}});
    return meal;
}

export const getTotalCaloriesForDay = async (user: string) => {
    const meals = await prisma.meal.findMany({where: {user, loggedAt: {gte: startOfTodayUTC()}}});
    const totalCalories = meals.reduce((acc, meal) => acc + meal.kcal, 0);
    return {totalCalories, meals}
}