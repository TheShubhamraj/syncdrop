import {cleanup,failure} from "@/lib/server";
export async function POST(req:Request){try{const secret=process.env.CRON_SECRET;if(!secret||req.headers.get("authorization")!=="Bearer "+secret)return Response.json({error:"Unauthorized"},{status:401});return Response.json(await cleanup())}catch(e){return failure(e)}}
export const GET=POST;
