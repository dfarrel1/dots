#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn rejects_expired_token() {
        let t = Token::new("abc", 0);
        assert!(t.validate(100).is_err());
    }
}
