import { type NextRequest } from 'next/server'
import { renderDuelistToken, SVG_HEADERS } from '@/pistols/tokens'
import { parseBigIntId } from '@/utils/params'
import { _returnError } from '@/app/api/_error'

// next.js app routerAPI routes
// https://nextjs.org/docs/app/building-your-application/routing/route-handlers#dynamic-route-segments
// https://nextjs.org/docs/app/building-your-application/routing/route-handlers#url-query-parameters

export type PistolsDuelistTokenImageSlugs = {
  duelist_id: string,
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<PistolsDuelistTokenImageSlugs> }
) {
  const { duelist_id } = await params
  const duelistId = parseBigIntId(duelist_id)
  if (duelistId === null) {
    return _returnError(`Invalid duelist_id [${duelist_id}]`)
  }
  const svg = await renderDuelistToken(duelistId, request.nextUrl.searchParams)
  return new Response(svg, { status: 200, headers: SVG_HEADERS })
}
