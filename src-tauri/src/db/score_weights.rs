//! Pondérations du score de compatibilité (cahier des charges §4.5). Les
//! valeurs conseillées et le calcul sont dans l'interface
//! (`src/core/offers/score.ts`) ; ici, seulement le choix de l'utilisateur.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ScoreWeights {
    pub skills: i64,
    pub experience: i64,
    pub education: i64,
    pub tools: i64,
    pub certifications: i64,
    pub languages: i64,
}

impl ScoreWeights {
    fn values(&self) -> [i64; 6] {
        [self.skills, self.experience, self.education, self.tools, self.certifications, self.languages]
    }
}

/// `None` : valeurs conseillées.
pub fn get(conn: &Connection) -> Result<Option<ScoreWeights>, AppError> {
    Ok(conn
        .query_row("SELECT skills, experience, education, tools, certifications, languages FROM score_weights WHERE id = 1", [], |r| {
            Ok(ScoreWeights {
                skills: r.get(0)?,
                experience: r.get(1)?,
                education: r.get(2)?,
                tools: r.get(3)?,
                certifications: r.get(4)?,
                languages: r.get(5)?,
            })
        })
        .optional()?)
}

pub fn save(conn: &Connection, weights: ScoreWeights) -> Result<ScoreWeights, AppError> {
    let v = weights.values();
    if v.iter().any(|w| !(0..=100).contains(w)) {
        return Err(AppError::Validation { field: "weights", code: "invalid" });
    }
    if v.iter().sum::<i64>() == 0 {
        return Err(AppError::Validation { field: "weights", code: "required" });
    }
    conn.execute(
        "INSERT OR REPLACE INTO score_weights (id, skills, experience, education, tools, certifications, languages)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)",
        params![v[0], v[1], v[2], v[3], v[4], v[5]],
    )?;
    Ok(weights)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    const W: ScoreWeights = ScoreWeights { skills: 40, experience: 30, education: 0, tools: 20, certifications: 5, languages: 5 };

    #[test]
    fn absentes_puis_enregistrees_et_remplacees() {
        let conn = db::open_in_memory();
        assert_eq!(get(&conn).unwrap(), None);
        save(&conn, W).unwrap();
        assert_eq!(get(&conn).unwrap(), Some(W));
        let other = ScoreWeights { skills: 100, ..W };
        save(&conn, other).unwrap();
        assert_eq!(get(&conn).unwrap(), Some(other));
    }

    #[test]
    fn valeurs_hors_bornes_ou_toutes_nulles_refusees_sans_rien_changer() {
        let conn = db::open_in_memory();
        save(&conn, W).unwrap();
        for bad in [-1, 101, i64::MAX] {
            assert_eq!(save(&conn, ScoreWeights { tools: bad, ..W }), Err(AppError::Validation { field: "weights", code: "invalid" }));
        }
        let zero = ScoreWeights { skills: 0, experience: 0, education: 0, tools: 0, certifications: 0, languages: 0 };
        assert_eq!(save(&conn, zero), Err(AppError::Validation { field: "weights", code: "required" }));
        assert_eq!(get(&conn).unwrap(), Some(W));
        assert!(conn.execute("INSERT INTO score_weights VALUES (2, 1, 1, 1, 1, 1, 1)", []).is_err(), "une seule ligne");
    }
}
