export interface ChesscomMeta {
  uuid?: string;
  url?: string;
  timeClass?: string;
  timeControl?: string;
  rated?: boolean;
  rules?: string;
  endTime?: number;
  eco?: string;
  opening?: string;
  whiteResult?: string;
  blackResult?: string;
  pgn?: string;
  fen?: string;
  accuracies?: {
    white?: number;
    black?: number;
  };
  /** Which side the looked-up player had in this game. */
  playerColor?: 'white' | 'black';
}

export interface ChesscomPlayer {
  username: string;
  playerId?: number;
  title?: string;
  name?: string;
  avatar?: string;
  countryUrl?: string;
  countryCode?: string;
  countryName?: string;
  location?: string;
  followers?: number;
  status?: string;
  joined?: number;
  lastOnline?: number;
  profileUrl: string;
  stats?: ChesscomStats | null;
}

export interface ChesscomRating {
  rating?: number;
  best?: number;
  record?: { win?: number; loss?: number; draw?: number };
}

export interface ChesscomStats {
  bullet?: ChesscomRating;
  blitz?: ChesscomRating;
  rapid?: ChesscomRating;
  daily?: ChesscomRating;
  tactics?: { rating?: number };
  puzzle_rush?: { best?: { score?: number } };
}

export interface ChesscomArchiveRef {
  year: number;
  month: number;
  label: string;
  url: string;
}

export interface ChesscomGameSide {
  username?: string;
  rating?: number;
  result?: string;
  uuid?: string;
}

export interface ChesscomGame {
  url?: string;
  pgn?: string;
  time_control?: string;
  time_class?: string;
  rated?: boolean;
  rules?: string;
  tournament?: string;
  match?: string;
  end_time?: number;
  start_time?: number;
  fen?: string;
  eco?: string;
  uuid?: string;
  white?: ChesscomGameSide;
  black?: ChesscomGameSide;
  accuracies?: { white?: number; black?: number };
  opening?: string;
}

export interface ChesscomGamesResponse {
  games: ChesscomGame[];
  fetchedAt: number;
}

export interface ChesscomArchivesResponse {
  archives: ChesscomArchiveRef[];
}

export interface ApiErrorShape {
  error: {
    code: string;
    message: string;
  };
}
