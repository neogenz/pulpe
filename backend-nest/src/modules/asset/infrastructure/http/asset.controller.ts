import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiNotFoundResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import {
  type NetWorthResponse,
  type AssetResponse,
  type AssetDeleteResponse,
  type AssetSnapshotsResponse,
  type AssetHistoryResponse,
  type AssetBudgetImpactResponse,
  type AssetTransferResponse,
} from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { ErrorResponseDto } from '@common/dto/response.dto';
import {
  AssetCreateDto,
  AssetUpdateDto,
  AssetSnapshotsCreateDto,
  NetWorthResponseDto,
  AssetResponseDto,
  AssetDeleteResponseDto,
  AssetSnapshotsResponseDto,
  AssetHistoryQueryDto,
  AssetHistoryResponseDto,
  AssetBudgetImpactQueryDto,
  AssetBudgetImpactResponseDto,
  AssetTransferCreateDto,
  AssetTransferUpdateDto,
  AssetTransferResponseDto,
} from './dto/asset-swagger.dto';
import { GetNetWorthUseCase } from '../../application/get-net-worth.use-case';
import { GetAssetHistoryUseCase } from '../../application/get-asset-history.use-case';
import { GetAssetBudgetImpactUseCase } from '../../application/get-asset-budget-impact.use-case';
import { CreateAssetUseCase } from '../../application/create-asset.use-case';
import { UpdateAssetUseCase } from '../../application/update-asset.use-case';
import { RemoveAssetUseCase } from '../../application/remove-asset.use-case';
import { RecordAssetSnapshotsUseCase } from '../../application/record-asset-snapshots.use-case';
import { DismissAssetSuggestionUseCase } from '../../application/dismiss-asset-suggestion.use-case';
import { CreateAssetTransferUseCase } from '../../application/create-asset-transfer.use-case';
import { UpdateAssetTransferUseCase } from '../../application/update-asset-transfer.use-case';
import { RemoveAssetTransferUseCase } from '../../application/remove-asset-transfer.use-case';
import { AssetMapper } from '../mappers/asset.mapper';

@ApiTags('Assets')
@ApiBearerAuth()
@Controller({ path: 'assets', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class AssetController {
  constructor(
    private readonly getNetWorthUseCase: GetNetWorthUseCase,
    private readonly getHistoryUseCase: GetAssetHistoryUseCase,
    private readonly budgetImpactUseCase: GetAssetBudgetImpactUseCase,
    private readonly createUseCase: CreateAssetUseCase,
    private readonly updateUseCase: UpdateAssetUseCase,
    private readonly removeUseCase: RemoveAssetUseCase,
    private readonly recordSnapshotsUseCase: RecordAssetSnapshotsUseCase,
    private readonly dismissSuggestionUseCase: DismissAssetSuggestionUseCase,
    private readonly createTransferUseCase: CreateAssetTransferUseCase,
    private readonly updateTransferUseCase: UpdateAssetTransferUseCase,
    private readonly removeTransferUseCase: RemoveAssetTransferUseCase,
    private readonly mapper: AssetMapper,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lit le patrimoine',
    description:
      "Catégories, avoirs avec leur dernière valeur, et totaux en devise de base au taux du jour. Un taux indisponible laisse l'avoir hors des totaux (`incomplete`).",
  })
  @ApiResponse({
    status: 200,
    description: 'Patrimoine récupéré avec succès',
    type: NetWorthResponseDto,
  })
  async getNetWorth(
    @User() user: AuthenticatedUser,
  ): Promise<NetWorthResponse> {
    const netWorth = await this.getNetWorthUseCase.execute(user);
    return { success: true, data: this.mapper.toNetWorthApi(netWorth) };
  }

  @Post('transfers')
  @ApiOperation({
    summary: 'Note un virement entre deux de mes comptes',
    description:
      "Deux comptes « ce que j'ai » actifs, du même côté du budget et de la même devise, comme les listent « De » et « Vers ». Sans `transferredAt`, le virement est daté de maintenant ; une date future est refusée. Ne touche aucun chiffre du budget ni la fortune nette.",
  })
  @ApiResponse({
    status: 201,
    description: 'Virement noté avec succès',
    type: AssetTransferResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Compte que les listes ne proposent pas, ou date future',
    type: ErrorResponseDto,
  })
  async createTransfer(
    @Body() createDto: AssetTransferCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetTransferResponse> {
    const data = await this.createTransferUseCase.execute(createDto, user);
    return { success: true, data };
  }

  @Patch('transfers/:id')
  @ApiOperation({
    summary: 'Modifie un virement',
    description:
      "Seul un compte changé est vérifié : un compte archivé ou passé de l'autre côté garde son virement, mais changer « De » revérifie la paire. `transferredAt: null` date le virement de maintenant. Une ligne de création ne change que de montant.",
  })
  @ApiParam({ name: 'id', description: 'Identifiant unique du virement' })
  @ApiResponse({
    status: 200,
    description: 'Virement modifié avec succès',
    type: AssetTransferResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Compte que les listes ne proposent pas, ou date future',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Virement introuvable',
    type: ErrorResponseDto,
  })
  async updateTransfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: AssetTransferUpdateDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetTransferResponse> {
    const data = await this.updateTransferUseCase.execute(id, updateDto, user);
    return { success: true, data };
  }

  @Delete('transfers/:id')
  @ApiOperation({ summary: 'Supprime un virement ou une ligne de création' })
  @ApiParam({ name: 'id', description: 'Identifiant unique du virement' })
  @ApiResponse({
    status: 200,
    description: 'Virement supprimé avec succès',
    type: AssetDeleteResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Virement introuvable',
    type: ErrorResponseDto,
  })
  async removeTransfer(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<AssetDeleteResponse> {
    await this.removeTransferUseCase.execute(id, user);
    return { success: true, message: 'Asset transfer deleted successfully' };
  }

  @Get(':id/history')
  @ApiOperation({
    summary: "Lit l'historique d'un avoir",
    description:
      "L'avoir calculé comme dans `GET /v1/assets` et une page de son historique, du plus récent au plus ancien : les saisies et, entre elles, l'effet de chaque mouvement pointé dans la devise de l'avoir. Passer `nextCursor` en `cursor` pour la page suivante.",
  })
  @ApiParam({ name: 'id', description: "Identifiant unique de l'avoir" })
  @ApiResponse({
    status: 200,
    description: 'Historique récupéré avec succès',
    type: AssetHistoryResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Identifiant, limite ou curseur invalide',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Avoir introuvable ou archivé',
    type: ErrorResponseDto,
  })
  async getHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AssetHistoryQueryDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetHistoryResponse> {
    const page = await this.getHistoryUseCase.execute(id, query, user);
    return { success: true, data: this.mapper.toAssetHistoryApi(page) };
  }

  @Get(':id/budget-impact')
  @ApiOperation({
    summary: "Calcule à blanc l'effet d'un changement de côté",
    description:
      "Avant d'enregistrer `separatedFromBudget` (ou de supprimer l'avoir, demandé avec `false`) : le nombre de prévisions et de mouvements libres de l'avoir qui changent de côté, le premier et le dernier mois concernés, et « Disponible à dépenser » du mois en cours avant et après. Ne modifie rien. Un avoir archivé est accepté.",
  })
  @ApiParam({ name: 'id', description: "Identifiant unique de l'avoir" })
  @ApiResponse({
    status: 200,
    description: 'Effet calculé avec succès',
    type: AssetBudgetImpactResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Identifiant ou réglage invalide',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Avoir introuvable',
    type: ErrorResponseDto,
  })
  async getBudgetImpact(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AssetBudgetImpactQueryDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetBudgetImpactResponse> {
    const data = await this.budgetImpactUseCase.execute(
      id,
      query.separatedFromBudget === 'true',
      user,
    );
    return { success: true, data };
  }

  @Post()
  @ApiOperation({
    summary: 'Crée un avoir avec sa première valeur',
    description:
      "Avec `fundedFromAssetId`, un compte séparé « ce que j'ai » de valeur positive s'ouvre avec l'argent d'un compte « ce que j'ai » actif du budget dans sa devise : saisie de départ à 0 et ligne « Création de … » du montant, dans la même transaction. Un autre compte est refusé (400).",
  })
  @ApiResponse({
    status: 201,
    description: 'Avoir créé avec succès',
    type: AssetResponseDto,
  })
  async create(
    @Body() createDto: AssetCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetResponse> {
    const entity = await this.createUseCase.execute(createDto, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Post('snapshots')
  @ApiOperation({
    summary: 'Enregistre de nouvelles valeurs',
    description:
      'Une photo par avoir, toutes à la même date. Un avoir `owe` refuse une valeur négative.',
  })
  @ApiResponse({
    status: 201,
    description: 'Valeurs enregistrées avec succès',
    type: AssetSnapshotsResponseDto,
  })
  async recordSnapshots(
    @Body() snapshotsDto: AssetSnapshotsCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetSnapshotsResponse> {
    const recordedAt = await this.recordSnapshotsUseCase.execute(
      snapshotsDto,
      user,
    );
    return { success: true, data: { recordedAt } };
  }

  @Post(':id/dismiss-suggestion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Obsolète : ne fait plus rien',
    deprecated: true,
    description:
      "Depuis que la valeur d'un avoir suit ce qui est pointé, il n'y a plus de proposition à écarter. Gardée pour iOS 1.14.x et Android : renvoie l'avoir sans rien écrire.",
  })
  @ApiParam({ name: 'id', description: "Identifiant unique de l'avoir" })
  @ApiResponse({
    status: 200,
    description: "L'avoir, inchangé",
    type: AssetResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Avoir introuvable',
    type: ErrorResponseDto,
  })
  async dismissSuggestion(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<AssetResponse> {
    const entity = await this.dismissSuggestionUseCase.execute(id, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Modifie un avoir',
    description:
      'Nom, catégorie, marqueur « dans Pulpe », archivage ou côté du budget. La devise et le sens sont figés à la création. Changer `separatedFromBudget` déplace tous les mouvements du compte, mois passés compris, et recalcule le résultat de chaque mois touché ; un compte archivé ne change pas de côté (400).',
  })
  @ApiParam({ name: 'id', description: "Identifiant unique de l'avoir" })
  @ApiResponse({
    status: 200,
    description: 'Avoir modifié avec succès',
    type: AssetResponseDto,
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: AssetUpdateDto,
    @User() user: AuthenticatedUser,
  ): Promise<AssetResponse> {
    const entity = await this.updateUseCase.execute(id, updateDto, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Supprime un avoir et son historique',
    description:
      "Les mouvements d'un compte séparé perdent leur compte et reviennent dans le budget : le résultat de chaque mois touché est recalculé.",
  })
  @ApiParam({ name: 'id', description: "Identifiant unique de l'avoir" })
  @ApiResponse({
    status: 200,
    description: 'Avoir supprimé avec succès',
    type: AssetDeleteResponseDto,
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<AssetDeleteResponse> {
    await this.removeUseCase.execute(id, user);
    return { success: true, message: 'Asset deleted successfully' };
  }
}
