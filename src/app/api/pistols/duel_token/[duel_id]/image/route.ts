import { type NextRequest } from 'next/server'
import { renderDuelToken, tokenHeaders } from '@/pistols/tokens'
import { parseBigIntId } from '@/utils/params'
import { _returnError } from '@/app/api/_error'

// next.js app routerAPI routes
// https://nextjs.org/docs/app/building-your-application/routing/route-handlers#dynamic-route-segments
// https://nextjs.org/docs/app/building-your-application/routing/route-handlers#url-query-parameters

export type PistolsDuelTokenImageSlugs = {
  duel_id: string,
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<PistolsDuelTokenImageSlugs> }
) {
  const { duel_id } = await params
  const duelId = parseBigIntId(duel_id)
  if (duelId === null) {
    return _returnError(`Invalid duel_id [${duel_id}]`)
  }
  const { svg, degraded } = await renderDuelToken(duelId, request.nextUrl.searchParams)
  return new Response(svg, { status: 200, headers: tokenHeaders(degraded) })
}
