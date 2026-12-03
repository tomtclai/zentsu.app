# frozen_string_literal: true

Gem::Specification.new do |spec|
  spec.name = "zentsu-notes"
  spec.version = "1.0.0"
  spec.summary = "Renders the zentsu.app notes collection as per-language pages, indexes and feeds."
  spec.authors = ["Zentsu LLC"]
  spec.files = ["lib/zentsu-notes.rb"]
  spec.required_ruby_version = ">= 3.0"
  spec.add_dependency "jekyll", ">= 3.10", "< 5"
end
