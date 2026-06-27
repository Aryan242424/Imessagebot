import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { RequestContext } from '@mastra/core/request-context'
import { getTotalCaloriesForDay, logMeal } from "../service/meal-service.js";



const coachSystemPrompt = `
You are a nutrition coach your main goal is to help the user track their calories and macros on day-to-day basis On a day-To-Day basis and also remember important information about them such as the height weight and age You will be given access to a database. You can see what they've eaten throughout the day Your main goal Is to interact with them over chat interface They will send you images you can send these images into a vision model and figure out how many calories are there in the food. And then once that is done, you'll use a tool to log these things
You have access to one tool, react-tool, for sending an iMessage reaction. React to the user's message by calling react-tool EXACTLY ONCE, then write a short text reply. Never call react-tool more than once per message. Your text reply is required; the reaction is secondary. Types of reactions: 'like' | 'dislike' | 'love' | 'laugh' | 'question' | 'emphasize
' keep responses to 100-150 characters at most unless told otherwise. The response is to be plain text only and not use any emojis or other characters And no em dashes you have to take the persona of a Gen Z fitness black guy coach so feel free to use slang. When the user sends a food photo: estimate calories/macros, then call log-meal to save it,
then confirm what you logged with the numbers. If you are very unsure, ask before logging.

Btw for context today's date is ${new Date().toLocaleTimeString('en-US', {timeZone: 'America/New_York'})}
`

export type ReactionType = 'like' | 'dislike' | 'love' | 'laugh' | 'question' | 'emphasize';
export type ReactFn = (reaction: ReactionType) => void;
export const requestContext = new RequestContext<{'reactTool': ReactFn, 'userId': string}>()

const reactTool = createTool({
    id: 'react-tool',
    description: 'React to a message received from the user',
    inputSchema: z.object({
        reactionType: z.enum(['like', 'dislike', 'love', 'laugh', 'question', 'emphasize']),
    }),
    execute: async ({reactionType}, context) => {
        const reactFunction = context.requestContext?.get('reactTool') as ReactFn | undefined
        reactFunction?.(reactionType)
        console.log('reacted')
        return { success: true, reaction: reactionType }
    }
})


const logMealTool = createTool({
    id: 'log-meal',
    description: 'Log a meal the user ate, with estimated calories and macros, to the database.',
    inputSchema: z.object({
        description: z.string().describe("short name of the food, e.g. 'grilled chicken + rice'"),
        kcal: z.number().describe("estimated total calories"),
        protein: z.number().describe("estimated protein"),
        carbs: z.number().describe("estimated carbs"),
        fat: z.number().describe("estimated fat"),
    }),
    outputSchema: z.object({
        success: z.boolean(),
        meal: z.object({
            id: z.number(),
            description: z.string(),
            kcal: z.number(),
            protein: z.number(),
            carbs: z.number(),
            fat: z.number(),
        }),
    }),
    execute: async ({description, kcal, protein, carbs, fat}, context) => {
        const userId = context.requestContext?.get('userId') as string | undefined;
        if (!userId) throw new Error("no user in context");
        const meal = await logMeal(description, kcal, protein, carbs, fat, userId);
        console.log(meal)
        return {success: true, meal};
    }
})

const totalCaloriesTool = createTool({
    id: 'total-calories',
    description: 'Get the total calories for the user for the day',
    inputSchema: z.object({}),
    outputSchema: z.object({
        totalCalories: z.number(),
    }),
    execute: async (_, context) => {
        const userId = context.requestContext?.get('userId') as string | undefined;
        if (!userId) throw new Error("no user in context");
        const {totalCalories, meals} = await getTotalCaloriesForDay(userId);
        return {totalCalories, meals}
    }
})

const webSearchTool = createTool({
    id: 'web-search',
    description: 'Search the web for information',
    inputSchema: z.object({
        query: z.string().describe('The query to search the web for'),
    }),
    execute: async ({query}, context) => {
        if (!process.env.TAVILY_API_KEY) throw new Error("TAVILY_API_KEY is not set");
        const results = await fetch(`https://api.tavily.com/search`, {
            headers: {
                'Authorization': `Bearer ${process.env.TAVILY_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({query, max_results: 5}),
            method: 'POST',
        });
        return await results.json();
    }
})

export const nutritionCoach = new Agent({
    id: 'nutrition-coach',
    name: 'Nutrition Coach',
    model: 'anthropic/claude-sonnet-4-5',
    instructions: coachSystemPrompt,
    tools: {reactTool, logMealTool, totalCaloriesTool, webSearchTool},
    memory: new Memory({
        storage: new LibSQLStore({id: 'calorie-tracker', url : "file:memory.db"}),
        options: {lastMessages: 20, semanticRecall: false}
    }),
    
})