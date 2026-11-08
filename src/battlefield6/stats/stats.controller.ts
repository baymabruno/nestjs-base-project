import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PlayersQueryService } from './players-query.service.js';
import {
  playerDetailsSchema,
  playerIdSchema,
  playerSchema,
  playerSearchQuerySchema,
  weaponDetailsSchema,
  weaponIdSchema,
  windowQuerySchema,
  weaponsSchema,
  type Battlefield6Player,
  type Battlefield6PlayerDetails,
  type Battlefield6WeaponDetails,
  type Battlefield6Weapons,
  type PlayerId,
  type PlayerSearchQuery,
  type WeaponId,
  type WindowQuery,
} from './stats.schemas.js';
import { WeaponsService } from './weapons.service.js';

// public routes: the weapons of the current season and the players
@ApiTags('Battlefield 6')
@Controller()
export class Battlefield6StatsController {
  constructor(
    private readonly weapons: WeaponsService,
    private readonly players: PlayersQueryService,
  ) {}

  @Get('/weapons')
  @ApiOkResponse({
    description:
      'The meta of the weapons in the window (the changes of the last 24 hours or 7 days of the players of the sample): pick rate, usage, kills per minute, accuracy, headshots, score and tier, with the Sym.gg attributes',
    standardSchema: weaponsSchema,
  })
  getWeapons(
    @Query({ schema: windowQuerySchema }) query: WindowQuery,
  ): Promise<Battlefield6Weapons> {
    return this.weapons.getWeapons(query.window);
  }

  @Get('/weapons/:weaponId')
  @ApiOkResponse({
    description:
      'A weapon: its meta in the window and the damage and time to kill by distance',
    standardSchema: weaponDetailsSchema,
  })
  @ApiNotFoundResponse({ description: 'No profile ever had the weapon' })
  getWeapon(
    @Param({ schema: weaponIdSchema }) { weaponId }: WeaponId,
    @Query({ schema: windowQuerySchema }) query: WindowQuery,
  ): Promise<Battlefield6WeaponDetails> {
    return this.weapons.getWeapon(weaponId, query.window);
  }

  // each search requests GameTools: fewer per client than the other routes
  @Get('/players/search')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOkResponse({
    description:
      'Finds a player by the exact name and stores the profile: the player enters the sample of the collection',
    standardSchema: playerSchema,
  })
  @ApiNotFoundResponse({ description: 'No player has the name' })
  @ApiServiceUnavailableResponse({
    description:
      'GameTools did not answer: the name was queued and the next collection looks it up',
  })
  @ApiTooManyRequestsResponse({ description: 'More than 10 searches a minute' })
  searchPlayer(
    @Query({ schema: playerSearchQuerySchema }) query: PlayerSearchQuery,
  ): Promise<Battlefield6Player> {
    return this.players.search(query);
  }

  @Get('/players/:playerId')
  @ApiOkResponse({
    description:
      'A player of the sample: the weapons of the last 7 days and the totals',
    standardSchema: playerDetailsSchema,
  })
  @ApiNotFoundResponse({ description: 'The player is not in the sample' })
  getPlayer(
    @Param({ schema: playerIdSchema }) { playerId }: PlayerId,
  ): Promise<Battlefield6PlayerDetails> {
    return this.players.getPlayer(playerId);
  }
}
