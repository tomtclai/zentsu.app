# frozen_string_literal: true

require "jekyll"
require "time"

module ZentsuNotes
  COLLECTION = "notes"
  TITLE_LIMIT = 70
  DESCRIPTION_LIMIT = 154
  FEED_LIMIT = 50
  FRONT_MATTER_DATE = %r!^date:[ \t]*["']?(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d))["']?[ \t]*$!.freeze
  SOURCE_URL = %r!\Ahttps?://\S+\z!.freeze
  FIRST_SENTENCE = %r{\A.*?(?:[。！？]|(?<!\d)[.!?](?=\s|\z))}.freeze

  class Generator < Jekyll::Generator
    safe true
    priority :normal

    def generate(site)
      collection = site.collections[COLLECTION]
      return if collection.nil?

      @site = site
      @settings = site.data.fetch("notes")
      collection.docs.each { |note| prepare(note) }
      withhold_unpublished(collection)
      collection.docs.group_by { |note| note.data["lang"] }.each do |language_key, notes|
        publish_section(language_key, newest_first(notes))
      end
    end

    private

    def prepare(note)
      id = note.basename_without_ext
      language_key = note.data["lang"].to_s.downcase
      language = @settings["languages"][language_key]
      campaign = @settings["campaigns"][note.data["market"].to_s]
      text = note.content.to_s.gsub(%r!\r\n?!, "\n").strip
      posted = posted_time(note)

      reject(note, "post_id must equal the file name #{id}") unless note.data["post_id"].to_s == id
      reject(note, "lang must be one of #{@settings["languages"].keys.join(", ")}, ignoring case") unless language
      reject(note, "market must be one of #{@settings["campaigns"].keys.join(", ")}") unless campaign
      reject(note, "source must be an http or https URL") unless SOURCE_URL.match?(note.data["source"].to_s)
      reject(note, "sources must be a list of http or https URLs") unless valid_sources?(note.data["sources"])
      reject(note, "date must be ISO 8601 with seconds and a UTC offset") unless posted
      reject(note, "the body holds no text") if text.empty?

      note.content = ""
      note.data.merge!(
        "layout" => "note",
        "lang" => language_key,
        "permalink" => "#{language["path"]}#{id}/",
        "text" => text,
        "title" => "#{headline(text)} | Zentsu",
        "description" => shorten(text, DESCRIPTION_LIMIT),
        "og_type" => "article",
        "store_campaign" => campaign,
        "posted_at" => posted.iso8601,
        "posted_on" => posted.strftime(language["date_format"]),
        "posted_rfc822" => posted.rfc2822
      )
    end

    def valid_sources?(sources)
      return true if sources.nil?

      sources.is_a?(Array) && !sources.empty? && sources.all? { |url| SOURCE_URL.match?(url.to_s) }
    end

    def withhold_unpublished(collection)
      withheld = collection.docs.reject { |note| @site.publisher.publish?(note) }
      withheld.each do |note|
        Jekyll.logger.warn "Notes:", "#{note.relative_path} is dated after this build and is left out"
      end
      collection.docs.replace(collection.docs - withheld)
    end

    def posted_time(note)
      stamp = File.read(note.path, :encoding => "UTF-8")[FRONT_MATTER_DATE, 1]
      stamp && Time.iso8601(stamp)
    rescue ArgumentError
      nil
    end

    def headline(text)
      first_line = text.lines.first.strip
      sentence = first_line[FIRST_SENTENCE] || first_line
      return sentence.sub(%r![.。:：]\z!, "") if sentence.length <= TITLE_LIMIT

      shorten(first_line, TITLE_LIMIT)
    end

    def shorten(text, limit)
      line = text.split.join(" ")
      return line if line.length <= limit

      cut = line[0, limit - 1]
      word_end = cut.rindex(%r!\s!)
      cut = cut[0, word_end] if word_end && word_end > limit / 2
      "#{cut.sub(%r![\s,;:、，]+\z!, "")}…"
    end

    def newest_first(notes)
      notes.sort_by { |note| [Time.iso8601(note.data["posted_at"]), note.basename_without_ext] }.reverse
    end

    def publish_section(language_key, notes)
      language = @settings["languages"][language_key]
      shared = { "lang" => language_key, "last_modified_at" => notes.first.data["posted_at"] }
      @site.pages << page(language["path"], "index.html", shared.merge(
        "layout" => "notes-index",
        "title" => "#{language["title"]} | Zentsu",
        "description" => language["description"],
        "notes" => notes
      ))
      @site.pages << page(language["path"], "feed.xml", shared.merge(
        "layout" => "notes-feed",
        "notes" => notes.first(FEED_LIMIT)
      ))
    end

    def page(directory, name, data)
      Jekyll::PageWithoutAFile.new(@site, @site.source, directory, name).tap do |generated|
        generated.content = ""
        generated.data.merge!(data)
      end
    end

    def reject(note, reason)
      raise Jekyll::Errors::FatalException, "#{note.relative_path}: #{reason}"
    end
  end
end
